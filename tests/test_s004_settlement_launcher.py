"""Offline unit test: launcher selection only, no browser or app is started."""
from contextlib import redirect_stderr
import importlib
import io
import sys
import types
import unittest
from unittest.mock import Mock, patch

playwright = types.ModuleType("playwright.sync_api")
for name in ("Browser", "Locator", "Page", "Playwright"):
    setattr(playwright, name, object)
playwright.Error = RuntimeError
playwright.TimeoutError = TimeoutError
playwright.sync_playwright = Mock(side_effect=AssertionError("unit test must not start Playwright"))
with patch.dict(sys.modules, {"playwright.sync_api": playwright}):
    capture = importlib.import_module("tools.screenshot_tool")

S004 = ["http://127.0.0.1:4174/", "--name", "settlement-exterior",
        "--profile", "fullhd-landscape,phone,phone-landscape",
        "--steps", "settle;shot:village-a;settle;shot:city", "--timeout", "300"]
FLAG = "--settlement-webgpu"


class SettlementLauncherTest(unittest.TestCase):
    def parse(self, cli, platform="linux"):
        with patch.object(capture.sys, "platform", platform):
            return capture.parse_args([*cli, "--out", "never-written-mocked-evidence"])

    def flags(self, args):
        runner = Mock(name="fake Chromium launcher")
        capture.launch(runner, args.renderer, args.chromium, args.browser_channel, args.headed,
                       args.country_webgpu, site_webgpu=args.site_webgpu,
                       settlement_webgpu=args.settlement_webgpu)
        runner.chromium.launch.assert_called_once()
        return runner.chromium.launch.call_args.kwargs["args"]

    def test_only_opted_in_s004_webgpu_selects_supported_arguments(self):
        cli = [*S004, "--renderer", "webgpu"]
        ordinary, opted = (self.parse(cli), self.parse([*cli, FLAG]))
        before, after = vars(ordinary).copy(), vars(opted).copy()
        self.assertFalse(before.pop("settlement_webgpu"))
        self.assertTrue(after.pop("settlement_webgpu"))
        self.assertEqual(before, after)
        self.assertEqual(self.flags(ordinary), capture.WEBGPU_ARGS)
        self.assertEqual(self.flags(opted), capture.COUNTRY_WEBGPU_ARGS)
        self.assertEqual(self.flags(opted), [
            "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
            "--enable-features=Vulkan", "--use-vulkan=swiftshader",
            "--use-webgpu-adapter=swiftshader", "--enable-dawn-features=allow_unsafe_apis",
        ])

    def test_webgl2_and_other_named_webgpu_launch_modes_are_unchanged(self):
        self.assertEqual(self.flags(self.parse([*S004, "--renderer", "webgl2"])), capture.WEBGL2_ARGS)
        generic = [S004[0], "--renderer", "webgpu"]
        self.assertEqual(self.flags(self.parse([*generic, "--scenario", "village"])), capture.WEBGPU_ARGS)
        self.assertEqual(
            self.flags(self.parse([*generic, "--scenario", "zoom-country", "--country-webgpu"])),
            capture.COUNTRY_WEBGPU_ARGS)
        self.assertEqual(
            self.flags(self.parse([*generic, "--name", "sites", "--steps", "settle;shot:site", "--site-webgpu"])),
            capture.COUNTRY_WEBGPU_ARGS)

    def test_opt_in_rejects_non_s004_or_conflicting_launch_modes(self):
        s004 = [*S004, "--renderer", "webgpu", FLAG]
        site = [S004[0], "--renderer", "webgpu", "--name", "sites", "--steps", "settle;shot:site", FLAG]
        for cli, platform in (
            ([*S004, "--renderer", "webgl2", FLAG], "linux"),
            (s004, "win32"), ([*s004, "--headed"], "linux"),
            ([*s004, "--browser-channel", "chrome"], "linux"),
            (site, "linux"), ([*s004, "--scenario", "village"], "linux"),
            ([S004[0], "--name", "settlement-exterior", "--renderer", "webgpu", FLAG], "linux"),
        ):
            diagnostics = io.StringIO()
            with self.subTest(cli=cli, platform=platform), redirect_stderr(diagnostics), self.assertRaises(SystemExit):
                self.parse(cli, platform)
            self.assertIn("--settlement-webgpu requires Linux", diagnostics.getvalue())


if __name__ == "__main__":
    unittest.main()
