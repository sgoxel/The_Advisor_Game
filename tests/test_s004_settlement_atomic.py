"""Offline capture-gate tests; all browser, transport and shot calls are mocked."""
import argparse
from contextlib import redirect_stderr, redirect_stdout
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, call, patch

from test_s004_settlement_launcher import capture


class SettlementAtomicEvidenceTest(unittest.TestCase):
    def setup_shot(self, renderer="webgpu", name="settlement-exterior", post=None):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        args = argparse.Namespace(out=directory.name, renderer=renderer, timeout=300,
                                  site_webgpu=False, headed=False, browser_channel=None,
                                  device_scale_factor=1, touch=False)
        page, trace = Mock(), Mock()
        session = capture.Session(page, args, name, "phone", (390, 844), [])
        trace.attach_mock(page, "page")
        trace.attach_mock(Mock(), "settle")
        session.settle = trace.settle

        def state(**overrides):
            return dict(ready=True, settled=True, pending=0, active=20,
                        tileStatusText="20 tiles ready", backend=renderer,
                        detailName="phone", presentation=None, error="") | overrides

        def evaluate(js):
            if "quiesceStreaming(false)" in js:
                return 73
            if "resumeStreaming()" in js:
                return None
            if js == capture.STATE_JS:
                return state(**(post or {}))
            raise AssertionError(f"unexpected page script: {js}")

        page.evaluate.side_effect = evaluate
        page.wait_for_function.return_value.json_value.return_value = state()
        path = Path(directory.name) / f"{name}-phone-village-a.png"
        stub = Mock(side_effect=lambda output, **_: output.write_bytes(b"unit-only mocked readback"))
        trace.attach_mock(stub, "png")
        session.capture_viewport = stub
        return session, trace, path

    @staticmethod
    def call_shot(session):
        with redirect_stdout(io.StringIO()), patch.object(capture, "write_records"):
            session.shot("village-a")

    def test_both_renderers_capture_once_inside_streaming_hold(self):
        for renderer in ("webgpu", "webgl2"):
            with self.subTest(renderer=renderer):
                session, trace, path = self.setup_shot(renderer)
                self.call_shot(session)
                acquire = trace.page.evaluate.call_args_list[0]
                self.assertIn("quiesceStreaming(false)", acquire.args[0])
                sdk = capture.READY_STATE_JS
                order = [call.page.evaluate(*acquire.args),
                         call.page.wait_for_function(sdk, polling=250, timeout=15000),
                         call.png(path, require_fresh_paint=True, require_attested_paint=True),
                         call.page.evaluate(capture.STATE_JS),
                         call.page.evaluate("window.advisorWorld.capturePresentation?.resumeStreaming()")]
                self.assertEqual([trace.mock_calls.index(x) for x in order],
                                 sorted(trace.mock_calls.index(x) for x in order))
                self.assertEqual(session.shots, 1)
                self.assertTrue(session.records[0]["postCaptureReadiness"]["consistent"])
                trace.png.assert_called_once()

    def test_nonsettled_or_wrong_renderer_retains_first_failure_without_recapture(self):
        for post, message in (
            ({"pending": 1}, "post=True/True/1"),
            ({"tileStatusText": "refining detail"}, "HUD="),
            ({"backend": "webgl2"}, "renderer mismatch"),
        ):
            with self.subTest(post=post):
                session, trace, _ = self.setup_shot(post=post)
                with self.assertRaisesRegex(capture.CaptureError, message):
                    self.call_shot(session)
                trace.png.assert_called_once()
                self.assertEqual(len(session.records), 1)
                if "backend" not in post:
                    self.assertFalse(session.records[0]["postCaptureReadiness"]["consistent"])
                self.assertIn("resumeStreaming()", trace.page.evaluate.call_args.args[0])

    def test_unready_pre_shot_releases_hold_without_readback(self):
        session, trace, _ = self.setup_shot()
        check = trace.page.wait_for_function
        check.side_effect = [Mock(), capture.PlaywrightTimeoutError("ready HUD not painted")]
        with self.assertRaisesRegex(capture.PlaywrightTimeoutError, "ready HUD not painted"):
            self.call_shot(session)
        trace.png.assert_not_called()
        self.assertIn("resumeStreaming()", trace.page.evaluate.call_args.args[0])

    def test_capture_error_keeps_first_reason_if_release_also_fails(self):
        session, trace, _ = self.setup_shot()
        trace.png.side_effect = capture.CaptureError("first compositor failure")
        trace.page.evaluate.side_effect = [73, capture.PlaywrightError("release transport disconnected")]
        diagnostics = io.StringIO()
        with redirect_stderr(diagnostics), self.assertRaisesRegex(capture.CaptureError, "first compositor failure"):
            self.call_shot(session)
        trace.png.assert_called_once()
        self.assertIn("resumeStreaming()", trace.page.evaluate.call_args.args[0])
        self.assertIn("release transport disconnected", diagnostics.getvalue())
        self.assertEqual(session.records, [])

    def test_unattested_s004_readback_does_not_use_unattested_fallback(self):
        session, trace, path = self.setup_shot()
        session.capture_x11_viewport = Mock()
        now = [0, 0, 24, 24, 31]  # Existing two transport budgets, no screencast frames.
        with redirect_stdout(io.StringIO()), patch.object(capture.time, "monotonic", side_effect=now):
            with self.assertRaisesRegex(capture.CaptureError, "no fresh compositor frame attested"):
                capture.Session.capture_viewport(session, path, require_attested_paint=True)
        session.capture_x11_viewport.assert_not_called()
        trace.page.screenshot.assert_not_called()

    def test_unrelated_named_capture_does_not_take_s004_hold(self):
        session, trace, path = self.setup_shot(name="other")
        self.call_shot(session)
        trace.png.assert_called_once_with(path, require_fresh_paint=False, require_attested_paint=False)
        self.assertEqual(trace.page.evaluate.call_args_list, [call(capture.STATE_JS), call(capture.STATE_JS)])


if __name__ == "__main__":
    unittest.main()
