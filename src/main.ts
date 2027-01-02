import {workerNameForActiveCampaign,ACTIVE_EPOCH_MS} from "./clock.ts";
import {wolfSpareViewAllowed} from "./wolf-spare-admission.ts";
import {requiredDogSceneTiles} from "./dog-scene-occupancy.ts";
import {createInstalledRaisedDogSupport,raisedDogClearanceTiles,installedDogPatrolClear} from "./dog-installed-support.ts";
import {surveyWarmDogTile} from "./dog-warm-survey.ts";
import type {DogPresentationLane} from "./dog-owned-lane.ts";
import {createSceneAnimalAttention,type SceneAttentionTarget} from "./animal-scene-attention.ts";
import {createDogBarkAudio} from "./dog-bark-audio.ts";
import {greatCircleDistance,type CanonicalPosition} from "./planet.ts";
import {createWildlifePlayerProximity} from "./wildlife-player-proximity.ts";
import {wildlifeNativeProximity} from "./wildlife-native-proximity.ts";
import {harborShoreNear,certifyHarborShoreRows,nearHarborShoreRows,harborShoreRowMask} from "./harbor-shore-dressing.ts";
import {fpsVillageWallPriority} from "./settlement-wall-fringe.ts";
import {certifyOrchardWorkArea,ORCHARD_PILOT,type OrchardWorkArea} from "./orchard-work-dressing.ts";
import {EMPTY_FUNGAL_GROUND,groundFungalForTile,applyFungalGround} from "./fungal-ground-light.ts";
import {installFungalGroundTerrain} from "./surface-presentation.ts";
import {FOREST_BIOME_RELEASE_SEED,marshReleaseOwner,fungalForestReleaseOwner} from "./forest-biome-release.ts";

import {roomDoorCoordinates,roomDoorPoint,roomDoorPlayer,selectReachableRoomDoor} from "./residence-door-frame.ts";
import type {RoomPartition} from "./residence-room-plan.ts";
import {ASH_DUNGEON_ID,ASH_DUNGEON_SECTION} from "./ash-dungeon-dressing.ts";
import {undergroundEntranceEnd,pauseSurfacePresentation} from "./underground-surface-presentation.ts";
import {enclosedAmbient,enclosedSunIntensity} from "./enclosed-light-tone.ts";
import {prepareMineLookoutScope,mineLookoutNearHall,mineLookoutExterior,mineLookoutUniforms,type MineLookoutScope} from "./mine-portal-lookout.ts";
import {installMossCaveMaterial,installNaturalCaveSurfaceMaterial,installKerranBakedCaveSurfaceMaterial,plainNaturalCaveSurface} from "./moss-cave-material.ts";
import {mineSurfaceSeedPhase} from "./mine-surface-encoding.ts";
import {installMineSurfaceMaterial,installRawMineSurfaceMaterial} from "./mine-surface-material.ts";
import {isMossVisualPilot} from "./moss-cave-visual.ts";
import { holdLeafyForestHalo } from "./fps-leafy-lod.ts";
import { installFpsLeafyWind } from "./fps-leafy-wind-material.ts";
import { leafyWindCullPad,leafyWindClock } from "./fps-leafy-wind.ts";
import {certifyMarshDriftwood,marshDriftwoodCurrent,type MarshDriftwoodCandidate,type MarshDriftwoodReceipt} from "./marsh-driftwood-placement.ts";
import type {ForestDressingReceipt} from "./forest-themed-dressing.ts";
import { FPS_FOREST_PROMOTION_MS,forestPromotionIndexCount } from "./fps-forest-promotion.ts";
import { INTERIOR_PREWARM_RADIUS_M, InteriorPrewarmResidency } from "./interior-prewarm.ts";
import { caveDryLipReady,caveSurfaceApproach,type CaveMouthReceipt } from "./cave-mouth-approach.ts";
import { planCaveInterior,nearbyCaveSections,type CaveInteriorPlan } from "./cave-room-plan.ts";
import {prepareReciprocalMineExtension} from "./mine-expansion-native.ts";
import { MINE_ENTRY_VERSION,planMineInterior,streamedMineSections,mineStreamFootprintReady,type MinePlan } from "./mine-route-plan.ts";
import { buildMineShell } from "./mine-shell-geometry.ts";
import { SUNKEN_STAIR_VERSION } from "./sunken-stair-approach.ts";
import { sunkenSkirtUniforms } from "./sunken-stair-skirts.ts";
import {sunkenApertureUniforms} from "./sunken-stair-aperture.ts";
import { buildSunkenStairShell,planSunkenStairInterior } from "./sunken-stair-plan.ts";
import type { UndergroundMouthKind } from "./cave-open-packet.ts";
import { caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket,rawMineRenderGeometry } from "./cave-runtime-packet.ts";
import { cavePhysicalMovement } from "./cave-physical-movement.ts";
import { residenceLeafDrawSwap,retainResidenceLeaf,prepareExteriorLeaf } from './residence-detail-leaf.ts';
import { residenceDoorReach, residencePrewarmCandidate, residenceFacadeWallOwnership, type ResidenceInteriorSource } from "./residence-interior-source.ts";
import { buildResidenceEntryPlan, type ResidenceEntryPlan } from "./residence-entry-plan.ts";
import {residencePartitionRelief} from "./residence-partition-relief.ts";
import { residenceDoorPartitions,residenceDoorFloorYM,residenceDoorsOnFloor } from "./residence-shell.ts";
import { buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded,planResidencePrewarmShell } from "./residence-tile-shell.ts";
import { clipResidenceRoadGeometry } from "./residence-road-overlay-geometry.ts";
import { buildResidenceWalkContact } from "./residence-walk-contact.ts";
import {advanceRoomHinge,startRoomHinge,type RoomHinge} from "./residence-door-hinge.ts";
import {inspectionCollision,type InspectionSolid,type InspectionBounds} from "./inspection-contact.ts";
import type {PilotFracture,PilotSaveScope} from "./residence-prop-save.ts";
import type {PilotMoveScope} from "./residence-prop-move.ts";
type PropsPilot = ReturnType<typeof import("./residence-prop-pilot-render.ts").mountResidencePropPilot>;
import type {StructureSurfaceRange} from "./geometry-core.ts";
import { createFoliageCardMaterial } from "./foliage-card-material.ts";
import { buildNearWoodlandMapGeometry } from "./woodland-map-presentation.ts";
import { localLampCandidates, unownedPoolIndices, type StreetlampPoolAnchor } from "./streetlamp-local.ts";
import { createStreetlampLocalScene } from "./streetlamp-local-scene.ts";
import {certifyForestFungal,type ForestFungalCandidate,type ForestFungalWorld} from "./forest-fungal-runtime.ts";
import {buildFpsForestGeometry,type FpsTrunkReceipt} from "./fps-forest-scene.ts";
import {captureFpsTrunkContact,fpsTrunkSolids,presentedFpsTrunkSolids,activeFpsTrunkPilot,type TrunkContactReceipt} from "./fps-tree-trunk.ts";
import {createTouchInspectionInput,mountTouchInspection,touchInspectionPhone} from "./inspection-touch.ts";
import { movementReleaseSettings } from "./movement-release-settings.ts";
import { applyEvidencePin, evidenceAllowsPin, evidenceAllowsSave, runEvidenceSafeSave, type EvidenceClockState } from "./evidence-clock.ts";
import {createInspectionInput} from "./inspection-input.ts";
import {createTvRemoteInput,detectTvRemote,mountTvRemote,offerTvPrompt} from "./tv-remote.ts";
import {mountInspectionHud} from "./inspection-hud.ts";
import { DEFAULT_GRAPHICS, FPS_DISTANCES, GRAPHICS_PREFERENCES_KEY, GRAPHICS_QUALITIES,
  fixedGraphicsRatio, readGraphicsPreferences, storeGraphicsPreferences, validGraphicsPreferences,
  type GraphicsPreferences } from "./graphics-preferences.ts";
import {FIELD_CROP_CLOSE_M} from "./field-crop-cards.ts";
import type {CropTile,createFieldCropScene} from "./field-crop-scene.ts";
import {marketPropRecipe} from "./market-prop-art.ts";
import {residenceFrontageCurrent,type ResidenceFrontageReceipt} from "./residence-frontage-dressing.ts";
import {streetDressingModelSize} from "./street-themed-dressing.ts";
import {nativePublicBuildingSigns,selectPublicSigns,type PublicSign} from "./public-building-signs.ts";
import type {createPublicSignScene} from "./public-sign-scene.ts";
import type {createThemedWorldScene,ThemedWorldSource} from "./themed-world-scene.ts";
import {nativePoiRenderProp} from "./rosefen-original-art.ts";
import {certifyReadOnlyResidenceLight,ordinaryResidenceLightOwner,readOnlyResidencePower,type ReadOnlyResidenceLightAppearance} from "./residence-light-appearance.ts";
import {residenceRoomPendant} from "./residence-room-light.ts";
import {createKeepFloorDressing} from "./keep-floor-dressing.ts";
import {applyResidenceWindowSky,residenceWindowSky,chateauInstalledGlassVisible,type ResidenceWindowSky} from "./residence-window-skylight.ts";
import {applyWindowContact,windowContactShadows,type WindowContactShadow} from "./residence-window-contact-shadow.ts";
import {windowDirectShadowIds} from "./residence-window-direct-shadow.ts";
import {createEnclosedContactScene} from "./enclosed-contact-cue-scene.ts";
import {residenceContactPatches,type InteriorContactPatch} from "./enclosed-contact-cues.ts";
import {applyResidenceBounce,installResidenceBounce,roomBounce,roomBounceRoster,type RoomBounce} from "./residence-room-bounce.ts";
import {applyNativeMasonryBounce,installNativeMasonryBounce,nativeMasonryBounce,nativeMasonryOwnerExclusive} from "./residence-native-wall-bounce.ts";
import {createResidenceDressingStream,createResidenceRoomLightSession,residenceDressingRooms,residenceCirculationLightRooms} from "./residence-dressing-stream.ts";
import {createResidenceRoomLightDeltas} from "./residence-room-light-delta.ts";
import {residenceDressingRuntime,type ResidenceDressingRuntimeReceipt} from "./residence-dressing-runtime.ts";
import {createHomeResidentPresentation,homeResidentCameraRoom} from "./resident-home-presentation.ts";
import type {DressingVolume} from "./residence-themed-dressing.ts";
import {planGenericHomeDressing,debugHomeDressingView,prepareGenericHomeDressingRecord,type GenericHomeDressingInput} from "./residence-dressing-generic.ts";
import {foundationCache} from "./foundation-cache.ts";
import {readResidenceDressingFoundation,RESIDENCE_DRESSING_FOUNDATION_VERSION} from "./residence-dressing-foundation.ts";
import {visibleForestVerge} from "./forest-verge-presentation.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {medievalWorldPropRenderCenterY} from "./forest-fern-presentation-art.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {createInspectionLock} from "./inspection-pointer-lock.ts";
import {borderTowerDressing,borderTowerDressingFloor} from "./border-watchtower-dressing.ts";
import {borderTowerOwnsPoint,borderTowerDoorApproach} from "./border-watchtower-runtime.ts";
import {createInspectionNativeWorld} from "./inspection-native-world.ts";
import {beginDoorInspection,inspectionEntryPlanAt,type InspectionDoorCandidateReceipt} from "./inspection-entry-target.ts";
import {INSPECTION_BODY,INSPECTION_CROUCH,inspectionWheelAction,lookInspection,lookTouchInspection,stepInspection,inspectionStepDuration,type InspectionCollision,type InspectionPose,type InspectionKeys} from "./inspection-locomotion.ts";
import {planDoorLightSwitches,groupDoorSwitchMounts,certifyDoorSwitchStance,aimedDoorLightSwitch,makeDoorSwitchGeometry,doorSwitchColours,type DoorLightSwitch} from "./residence-door-switch.ts";
import {inspectionGroundFocus,inspectionEntry,inspectionHalo,inspectionNearCandidates,inspectionRecenterMotion,inspectionStreamRefresh,inspectionTile,inspectionViewLine,inspectionViewPoint,inspectionVerticalFov,inspectionTerrainCoverageView,INSPECTION_LENS} from "./inspection-view.ts";
import { cameraFocusGeometry } from "./camera-focus-footprint.ts";
import {captureInspectionTileSource,createInspectionDetailCache,type InspectionTileSource} from "./inspection-detail-cache.ts";
import {urgentTerrainTrimPressure} from "./urgent-terrain-pressure.ts";
import type {createGroundBillboardDriver,BillboardInput,ForestBillboardDemand,BillboardWarmContext} from "./grass-preview-driver.ts";
// Opt-in only; an ordinary Pages visit still uses the original grass renderer and lens.
const grassPreview=new URLSearchParams(location.search).get("grassPrototype")==="120";
import {windPhase} from "./wind.ts";
import type {startCampaignWolves} from "./wolf-game-boot.ts";
import type {NativeEvidenceLease} from "./wolf-native-evidence-cache.ts";
import {crowAtlasProof} from "./conifer-crow-atlas.generated.ts";
import {createCrowReceiptTracker} from "./conifer-crow-receipt.ts";
import {eagleSupportCertificateBytes,eagleSupportHashMatches,selectedEagleCertificate} from "./eagle-native-support-packet.ts";
import type {createHighlandEagleScene,resolveFixedNativeAtlasEagle} from "./highland-eagle-scene.ts";
import {CHIMNEY_SMOKE_LIMITS,chimneyMouthsInView,type ChimneyMouth} from "./chimney-smoke.ts";
import type {createChimneySmokeScene} from "./chimney-smoke-scene.ts";
import { residentFootRingGeometry } from "./resident-foot-ring.ts";
import { separateVisibleActors } from "./actor-separation.ts";
import {mountAmbientLocalSpeech} from "./ambient-local-speech.ts";
import { createAmbientChatter,projectChatterListener,chatterListenerNear,type ChatterActor,type ChatterListener } from "./ambient-chatter.ts";
import { setupUiShell } from "./ui-shell.ts";
import { debugLog } from "./debug-log.ts";
import { debugMode, inspectDoorMode, holdTemporaryDoor } from "./debug-mode.ts";
import { emptyInventory, itemsHeldBy, parseInventory, seededItems, serializeInventory, type InventoryState } from "./inventory.ts";
import { performItemTransfer } from "./item-transfer.ts";
import { isNightSecond, litBuildingCodes, litSetKey, mergeGlowGeometry, occupiedWindowGeometry, occupiedWindowCircuitGate, occupiedWindowTileKey, residenceLightingPeriod, GLOW_VISIBILITY_EPSILON } from "./night-lighting.ts";
import {interiorWindowViewOwner} from "./residence-window-view.ts";
import {residencePaneCircuitPlan} from "./residence-window-circuit-plan.ts";
import {selectPaneGlow,validPaneGlowRanges} from "./residence-window-glow-ranges.ts";
import {RESIDENCE_OUTER_THICKNESS_M} from "./residence-dimensions.ts";
import {retainSwitchedPaneCircuits,readSwitchedPaneCircuits} from "./residence-pane-circuit-delta.ts";
import { ResidentQueryQueue, mergeResidentQueries, currentResidentSnapshot, residentDispatchAllowed, residentMayTakeIdleWorker, residentColdQueryCanStart, residentActorSnapshotMayMarkPresented, residentWorkerShardPlan, terrainWorkerIndexAvoidingWarmResident, residentActorPickDistance, residentActorPaintedTapFraction, residentActorPickPrefersFront, residentActorInFront, nearestPickableKeyboardResident, residentMotionFraction, residentWalkingPolyline, residentWalkingHeadingDelta, residentStationaryWithinActivity, residentStationaryPartialCarryover, selectedResidentVisibleInView, selectedResidentCurrentCarryover, inspectedResidentSource, residentLabelRightOfActor, ownedDoorLabelClearOfResident, residentQueryLimitForView, residentViewSearchWindow, residentFpsViewport, residentGateWatchFocus, residentSnapshotDisplayTick, RESIDENT_SNAPSHOT_MAX_LAG_TICKS, RESIDENT_ACTOR_SCAN_BUDGET, RESIDENT_ACTOR_FIRST_LOOK_BUDGET, activeResidentWorkers, type ResidentQuery, type ResidentQueryJob, type ResidentQueryResult } from "./resident-query.ts";
import { TIME_SCALE } from "./clock.ts";
import { createWildernessOverlay } from "./wilderness-overlay.ts";
import type { createWildDuckScene } from "./wild-duck-scene.ts";
import type { createPigeonScene } from "./pigeon-scene.ts";
import { PIGEON_DETAIL_LIMIT_M } from "./pigeon-focus.ts";
import type { createWildFrogScene } from "./wild-frog-scene.ts";
import { FROG_DETAIL_LIMIT_M } from "./world-wild-frogs.ts";
import type { createRabbitScene } from "./rabbit-scene.ts";
import { nearbyWilderness } from "./wilderness.ts";
import { compareText } from "./compare-text.ts";
import {SETTLEMENT_ICON_FROM_SCALE, settlementSmallDetailsVisible} from "./political-presentation.ts";
import {closeLightingEnabled, closeLightingWeight, eveningLightWeight} from "./street-lighting.ts";
import {emergencyTerrainRootVisible,nextForegroundTerrainJob,fpsDistantCanopyOwnsFrame, inspectionSceneryFringe} from "./inspection-terrain-streaming.ts";
import {coverageKey, tileJobKey, progressiveDetailKeys, visibleCoverageKeys, type TileJobKind} from "./streaming-coverage.ts";
import { StartupProgressTracker,StartupWorkRate,startupPhase,STARTUP_HISTORY_KEY,STARTUP_TIMING_MARK,STARTUP_HIDDEN_MARK,readComparableStartupHistory,writeStartupHistory,startupTimeText,defaultStartupTimeText,startupDisplay,type StartupState,type StartupProgress,type StartupWorkCount,type StartupPhase,type StartupObservedWork } from "./startup-progress.ts";
import { residentFactSuffix, terrainDetailLabel, initialWorldReady, zoomPreparationLabel } from "./readiness-presentation.ts";
import {elevationToRenderY, visibleSurfaceElevation, tiltedGroundPickDistance, firstComposedSurfaceRayHitDistance} from "./render-frame.ts";
import * as pc from "playcanvas";
import { loadDefaultCharacter, DEFAULT_CHARACTER_HEIGHT_M } from "./default-character.ts";
import { characterDrawableMeshes, summarizeCharacterPresentations } from "./character-model-policy.ts";
import { labelAnchorFingerprint, labelLayoutNeedsMeasurement } from "./label-layout-cache.ts";
import { setText } from "./idle-write-guard.ts";
import { CHARACTER_TYPES, characterHeightM } from "./characters.ts";
import { metresToSource } from "./physical-scale.ts";
import { nearbyCriticalSites } from "./sites.ts";
import { settlementHomeFor, settlementExteriorFor } from "./settlement-exterior.ts";
import { daylightAt, daylightAtLongitude, advanceDaylight, type Daylight } from "./daylight.ts";
import {fpsNightExposure} from "./fps-night-exposure.ts";
import {createNightStarScene} from "./night-star-scene.ts";
import {starTwinkleUniform} from "./star-twinkle.ts";
import {roadNormalDirectWeight, rockNormalDirectWeight} from "./surface-detail.ts";
import {nearSkySeedPhase} from "./near-sky-weather.ts";
import {nearSkyCelestial} from "./near-sky-celestial.ts";
import {createFpsSunGlareScene} from "./fps-sun-glare-scene.ts";
import { FANTASY_DAY_SECONDS, clockLabel, fantasySecondOfDay, localDayIndex, localSecondOfDay, localWeekday, timeZoneOffsetHours } from "./clock.ts";
import { anchorNames, buildingPopupCode, updateBuildingPopupOccupants, hideNpcPopup, npcPopupCode, residentObservationPoint, residentFocusPoint, setPopupNavigator, setPopupResidentFocus, setSiteVisitAdvisor, setItemGiveAdvisor, setBelongingsReader, popupFocusHalfHeight, popupOwnedHomeFacing, ownedDoorPinAtFocus, type OwnedDoorViewPin, showBuildingPopup, showNpcPopup, showSettlementPopup, showWildernessPopup, type BuildingInfo } from "./npc-popup.ts";
import type { Resident } from "./simulation.ts";
import { wrapSourceX } from "./planet.ts";
import "./style.css";
import { forestCoarseWeight, forestDetailZoomBand } from "./forest-detail-zoom.ts";
import "./ui-kit.css";
import {
  WORLD_SEED,
  WORLD_SIZE,
  cellAt,
  cellSeed,
  heightAt,
  finalSurfaceAt,
  inspectionDryBridgeLandingHeightAt,
  resolvedSettlementHomeDoorFor,
  finalSurfaceEvidenceAnchors,
  selectTiles,
  cameraSideReliefReach,
  featuresFor,
  tileForPosition,
  cameraElevationForHalfHeight,
  viewBounds,
  tileAt,
  type Tile,
  type View,
} from "./world.ts";
import {
  nearestPlace,
  continentAt,
  continentalEnvelope,
  continents,
  countries,
  cities,
  villages,
  places,
  roads,
  macroPopulationSummary,
  roadJunctions, roadConnections, roadNetworkTelemetry,
  type Place,
} from "./geography.ts";
import type { Geometry, TileGeometry } from "./geometry.ts";
import { isGeometryLayer } from "./geometry-core.ts";
import { terrainTint } from "./geometry.ts";
import { macroLakes, mountainSystems } from "./macro-geography.ts";
import { climateSampleAt } from "./climate.ts";
import { drainageRecipes, hydrologyTelemetry, hydrologyTopology, freshwaterAccessAt, naturalSurfaceAt } from "./hydrology.ts";
import { forestBodiesVisibleAtScale, roadRepresentationAtScale, roadVisibleAtScale, reliefSceneryVisible, LOD_BLEND_SECONDS, SURFACE_PRESENTATION, createTerrainMaterial, installLodCoverage, installLitSurfaceDetail, installFoliageSway, localDetailWeight } from "./surface-presentation.ts";
import { AdvisorPanel } from "./advisor-panel.ts";
import {directResidentPhysicalTarget,mountDirectResidentDialog,residentApproachAdmitted,sameResidentApproach,residentApproachChanged,type ResidentApproachObservation,type ResidentApproachSignature} from "./resident-direct-talk.ts";
import {Conversation,peerDialogueParticipant,type AdvisorFacts} from "./advisor-dialogue.ts";
import {createLocalEncounterProvider,LocalReactionCooldown,type LocalGateReactionFacts,type EncounterProvider,type EncounterRequest,type EncounterBinding} from "./dialogue-topics.ts";
import {readWorldDelta} from "./world-entity-delta.ts";
import {createCampaignPlayerInvitationAuthority,type InvitationVerifiedFrame} from "./campaign-player-invitation.ts";
import {INVITATION_OBSERVED_MS,INVITATION_REACH_M,invitationRelationScope,invitationRelationCodec,type InvitationObservation,type InvitationConsequence} from "./resident-invitation.ts";
import { getProtagonistCode, restoreProtagonist, setProtagonistCode, subscribeProtagonist } from "./protagonist.ts";
import { adviceVerdict, eveningAdviceFor, loadCharacter, saveCharacter, cachedResidentProfileEvidence,restoreResidentProfileExceptionScope,residentProfileExceptionScope,invalidateResidentProfileExceptionScope } from "./character-state.ts";
import {captureMainResidentProvenance,mainResidentPolicyStillCurrent,MAIN_SPARSE_READ_LIMIT,type CapturedResidentAuthority,type ResidentWorkerAuthority} from "./resident-main-provenance.ts";
import type {ResidentProvenanceContext} from "./resident-provenance-packet.ts";
import {readLocalResidentExceptionScope} from "./resident-local-exception-scope.ts";
import { dailyPlan } from "./routines.ts";
import { resolveCampaign,readCampaign, type CampaignRecord } from "./campaign.ts";
import { WORLD_FOUNDATION_VERSION } from "./config.ts";
import { WORLD_FAILURE_EVENT } from "./seed-recovery.ts";
import { finishStaleChunkRecovery } from "./stale-chunk-recovery.ts";
import {
  LEGACY_SITE_VISITS_KEY,
  inventoryStorageKey,
  legacyInventoryKey,
  commitJournal,
  emptyJournal,
  importLegacySiteVisits,
  loadJournal,
  projectSiteVisits,
  recordAcceptedSiteVisit,
  type CampaignJournal,
} from "./campaign-journal.ts";
import { CampaignPanel } from "./campaign-panel.ts";
import { startOverCampaign } from "./seed-dialog.ts";
import { buildLedger } from "./memory-ledger.ts";
import type { TileJob } from "./streaming-coverage.ts";
import type { createDogGameFeed } from "./dog-game-feed.ts";
import { describeDeviceLoss, describeRecovery, type PreservedState, type RebuildTarget, type RecoveryReport } from "./renderer-recovery.ts";
import { LazySimulation, populationOf, guardCoverageAt, residentAtAssignedGatePost, dutyGuardCodesNearView, residentOccupiesBuilding, residentInsideRenderedService, residentViewQuery, residentOrderFor, residentWalkableSurface, itemExchangeLegalBetween } from "./simulation.ts";
import { FantasyClock } from "./clock.ts";
import { createRenderer, rendererState } from "./renderer.ts";
import {mountVrInspection} from "./webxr-inspection.ts";
import {bootGameplayReady,createBootInputGate} from "./boot-gameplay-gate.ts";
import { GlobeView } from "./globe-view.ts";
import { updateRouteOverlay } from "./route-overlay.ts";
import { inspectRegion, continuityTelemetry, terrainQuery, clearContinuityDetail } from "./continuity-runtime.ts";
import { setContinuityOverlay, updateContinuityOverlay, continuityOverlayBytes } from "./continuity-overlay.ts";
import type { RouteProjector } from "./route-overlay.ts";
import {
  PLANET_RADIUS,
  POLE_DISTANCE,
  CANONICAL_PLANET_RADIUS,
  CANONICAL_PLANET_CIRCUMFERENCE,
  canonicalCellId,
  canonicalFootprintForHalfHeight,
  flatToLonLat,
  lonLatToFlat,
  lonLatToSource,
  sourceToLonLat,
  wrapX,
  halfHeightForCanonicalFootprint,
  CANONICAL_PLANET_DIAMETER,
  CANONICAL_METRES_PER_SOURCE_UNIT,
  type LonLat,
} from "./planet.ts";
import {
  GPU_LOCAL_LIMIT_M,
  REBASE_THRESHOLD_M,
  LocalRenderFrame,
  type PatchConversionStats,
} from "./render-frame.ts";
import {
  HANDOFF_LOCAL_HALF_HEIGHT,
  HANDOFF_GLOBE_HALF_HEIGHT,
  projectionTransitionForHalfHeight,
  advanceProjectionTransition,
  scaleLabelForHalfHeight, isHeroScale,
  SCALE_LADDER,
  MIN_HALF_HEIGHT, HERO_HALF_HEIGHT,
  scaleValueForHalfHeight,
  scaleOptionLabel,
} from "./handoff.ts";
import {
  coordinateLabel,
  distanceLabel,
  draggedFocus,
  parallelDragFocus,
  surfaceDistance,
  placeLabels,
  type Rect,
} from "./navigation.ts";
import {
  estimateGeometryBytes,
  withinStreamingBudget,
  shouldTrimCombinedBytes,
  streamingMemoryReservationFits,
  canPrefetchStreamingJob,
  generationWorkerCount,
  streamingBudgetForPool,
  UPLOAD_FRAME_BUDGET_MS,
  offerReadyResidenceDrawFirst,
  offerPendingResidenceDoorFirst,
  offerDeferredThemedUploadFirst,
  type StreamingBudget,
} from "./streaming.ts";
import { nextPixelRatio, RESOLUTION_DECISION_SECONDS } from "./render-resolution.ts";
import { residentGpuHitAllows } from "./resident-gpu-pick.ts";
import { structuralMeshBlocksSegment, residentOcclusionReachDepth } from "./resident-scene-occlusion.ts";
import { BoundedTimingSamples, ResidentQueryPhaseSamples, TileWorkerPhaseSamples } from "./streaming-metrics.ts";

/** WP-S002-003-003 runtime streaming budgets. */
/** Canonical 1/2500 globe-dominant anchor, converted through the temporary S001 presentation adapter. */
const GLOBE_FROM = HANDOFF_GLOBE_HALF_HEIGHT;
/** One shared final surface; preview replacement must not recolor a visible map. */
const GLOBE_PASSES = [
  { width: 1024, samples: 1 },
];
/** Terrain color interpretation is identical in the globe and flat representations. */
const GLOBE_RELIEF = SURFACE_PRESENTATION.relief;
const FLAT_BACKDROP = new pc.Color(0.65, 0.71, 0.65);
/** Backdrop behind the flat map, recoloured by local daylight (see applyDaylight). */
const flatBackdrop = FLAT_BACKDROP.clone();
let continuityWorkerBytes = 0;
const NATURAL_WORKER_SCRATCH_RESERVE_BYTES=32*1024*1024;
let continuityWorkerState: ReturnType<typeof continuityTelemetry> | undefined;
let discardedPresentationJobs = 0;
const continuityCpuBytes = () => continuityRetainedBytes() + continuityTransientBytes();
/**
 * Retained continuity cost: data the app keeps for the life of the page.
 */
const continuityRetainedBytes = () => {
  const state = continuityTelemetry();
  const atlasBytes = (window as unknown as { politicalAtlas?: { state: { presentationBytesEstimated?: number } } })
    .politicalAtlas?.state.presentationBytesEstimated || 0;
  return atlasBytes + continuityWorkerBytes + state.cpuBytesEstimated + continuityOverlayBytes();
};
/**
 * Transient continuity cost: worker scratch and the in-progress globe surface
 * buffer. These are real memory while work is in flight but are released
 * afterwards, so they must not be reported as permanently retained.
 */
const continuityTransientBytes = () => {
  const state = continuityTelemetry(),
    preparingBytes = globeWorker
      ? state.coarseRegistryBytesEstimated + state.hydrologyCpuBytesEstimated + 4096 * 1024 + (GLOBE_PASSES[globePass]?.width || 0) ** 2 * 2
      : 0;
  return inFlight * NATURAL_WORKER_SCRATCH_RESERVE_BYTES + preparingBytes;
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
let canvas = $<HTMLCanvasElement>("world");
const view: View = {
  x: villages[0].x,
  z: villages[0].z + metresToSource(6),
  halfHeight: HERO_HALF_HEIGHT,
  // A hidden or minimised page can report a 0x0 viewport; 0/0 would poison every projection.
  aspect: innerWidth > 0 && innerHeight > 0 ? innerWidth / innerHeight : 16 / 9,
  yaw: -0.22,
  pixels: Math.max(1, innerHeight),
};
// Presentation-only inspection angle; changing it never changes the canonical view or SEED.
let bridgeInspectionAngle = false;
const renderFrame = new LocalRenderFrame(view.x, view.z);
let ready = false,
  selectedCode = "",
  activeKeys: string[] = [],
  wanted: Tile[] = [],
  errorText = "";
let app: pc.AppBase, camera: pc.Entity, flatRoot: pc.Entity;
let globe: GlobeView | undefined,
  globeWorker: Worker | undefined,
  globeShown = false,
  globePass = 0, // surface passes applied so far
  globeFit = PLANET_RADIUS * 2.6; // view half-height that frames the whole globe
const globePoint = new pc.Vec3(),
  flatLabelPoint = new pc.Vec3(),
  transportGroundPoint = new pc.Vec3();
let projectionTransition = 0,
  desiredProjectionTransition = 0,
  handoffActive = false,
  handoffDirection = "none",
  handoffRequestedAt = 0,
  handoffDurationMs = 0,
  handoffPreparationStarted = 0,
  handoffPreparationWaitMs = 0,
  handoffBlendDurationMs = 0,
  handoffWaitingForDestination = false,
  slowFrameCount = 0,
  droppedFrameCount = 0,
  detailedMaxHorizontalM = 0,
  detailedMaxFloat32ErrorM = 0;
let residenceInteriorMaterial:pc.StandardMaterial|undefined;
let homeInteriorSurfaceMaterial:pc.StandardMaterial|undefined;
let mossCaveMaterial:pc.StandardMaterial|undefined;
let ordinaryCaveRockMaterial:pc.StandardMaterial|undefined,ordinaryCaveRouteMaterial:pc.StandardMaterial|undefined;
let kerranCaveTorchMaterial:pc.StandardMaterial|undefined;
let rawMineSurfaceMaterial:pc.StandardMaterial|undefined;
let shallowMineLanternMaterial:pc.StandardMaterial|undefined,dungeonStoneMaterial:pc.StandardMaterial|undefined;
const ordinaryCaveOrigin=new Float32Array(3),rawMineOrigin=new Float32Array(3);
const mossStoneOrigin=new Float32Array(3),mineStoneOrigin=new Float32Array(3),dungeonStoneOrigin=new Float32Array(3);
let worldMaterial: pc.StandardMaterial | undefined;
let foliageCardMaterial: pc.StandardMaterial | undefined;
/** Alpha-tested woodland leaf cards that also carry the shared canopy breeze. */
let woodlandCardMaterial: pc.StandardMaterial | undefined;
let animatedLeafyCardMaterial: pc.StandardMaterial | undefined;
const fpsLeafyWindClock=new Float32Array(2);
let fpsLeafyPhaseOverride:number|null=null;
const leafyFpsDiagnostic = location.hostname === "127.0.0.1" &&
  new URLSearchParams(location.search).has("leafy-fps-proof");
/** Lit material for tree canopies that carry a per-vertex breeze weight. */
let foliageMaterial: pc.StandardMaterial | undefined;
/** Evidence-only pinned canopy phase; null follows real time. */
let leafSwayPhaseOverride: number | null = null;
/** Counts taken at upload time: what the GPU was actually given for canopy sway. */
const foliageUploadStats = { foliageMeshes: 0, swayVertices: 0, swayPeak: 0 };
let nightGlowMaterial: pc.StandardMaterial | undefined, lampPoolMaterial: pc.StandardMaterial | undefined;
let residenceGlassMaterial:pc.StandardMaterial|undefined;
let eveningGlow = 0;
let displayedDaylight:Daylight|undefined, targetDaylight:Daylight|undefined;
const daylightTintUniform = new Float32Array([1,1,1]);
/** Direction towards the sun (world space) for the terrain's procedural relief shading. */
const sunDirUniform = new Float32Array([0.4,0.8,0.45]);
/** The sun's light (set at start-up) so the camera can fit its shadow range to the view. */
let sunLight: pc.LightComponent | undefined;
let terrainMaterial: pc.StandardMaterial | undefined;
let forestTerrainMaterial: pc.StandardMaterial | undefined;
let midForestTerrainMaterial: pc.StandardMaterial | undefined;
let lowerFringeBandKey = "";
let lowerFringeBand: readonly [number,number] = [0,0];
let midForestBandKey = "";
let midForestBand: readonly [number, number] = [0, 0];
let forestBandKey = "";
let forestBand: readonly [number, number] = [0, 0];
let coarseTerrainMaterial: pc.StandardMaterial | undefined;
let coarseTerrainLayer: pc.Layer, coverageTerrainLayer: pc.Layer;
let coverageTiles: Tile[] = [], coverageComplete = false, coverageStartedAt = 0, coverageDurationMs = 0;
let initialWorldComplete = false;
let staleRecoveryReadyConfirmed = false;
document.documentElement.dataset.advisorMain="started";
window.dispatchEvent(new Event("advisor:main-started"));
// Measure the actual startup work after campaign selection. A previous
// genuinely playable matching device/profile run calibrates elapsed/total;
// the nominal default ETA does not constitute measured progress.
const startupWorkStartedAt=performance.getEntriesByName(STARTUP_TIMING_MARK,"mark").at(-1)?.startTime??performance.now();
const startupProgress=new StartupProgressTracker(),startupWorkRate=new StartupWorkRate();
let startupTimingProfile="",startupProfileCheckAt=0,startupHistoryComparable=!document.hidden&&!location.search&&!performance.getEntriesByName(STARTUP_HIDDEN_MARK,"mark").length;
let startupDisplayedPercent:number|null=null,startupDisplayedKind:string|undefined;
let startupPresentationStarted=false;
document.addEventListener("visibilitychange",()=>{if(!initialWorldComplete&&document.hidden){startupHistoryComparable=false;startupProgress.setHistory([]);startupWorkRate.update(performance.now(),undefined);}});
const startupEarlyClock=setInterval(()=>{
  if(initialWorldComplete||startupPresentationStarted||$("loading").hidden){clearInterval(startupEarlyClock);return;}
  setText($("loading-time"),defaultStartupTimeText(performance.now()-startupWorkStartedAt));
},1000);
function currentStartupTimingProfile(){
  return JSON.stringify([WORLD_SEED,rendererState.backend,graphicsPreferences.quality,graphicsPreferences.distanceM,
    generationWorkers,Boolean(inspectionDetail),phoneInspectionSupported||tvEnabled,
    Math.round(innerWidth/100),Math.round(innerHeight/100),Math.round(devicePixelRatio*10),
    Boolean((globalThis as Record<string,unknown>).__advisorFoundationHydrated)]);
}
function showStartupProgress(p:StartupProgress,message:string,state:StartupState,work?:StartupObservedWork){
  startupPresentationStarted=true;
  const display=startupDisplay(p,state,work);
  if(display.percent!==startupDisplayedPercent||display.kind!==startupDisplayedKind){
    startupDisplayedPercent=display.percent;startupDisplayedKind=display.kind;
    const bar=$("loading-bar"),fill=$("loading-fill");
    bar.dataset.progressKind=display.kind;
    if(display.percent===null){bar.removeAttribute("aria-valuenow");fill.style.removeProperty("width");}
    else{bar.setAttribute("aria-valuenow",String(display.percent));fill.style.width=`${display.percent}%`;}
  }
  const bar=$("loading-bar");if(bar.getAttribute("aria-label")!==display.ariaLabel)bar.setAttribute("aria-label",display.ariaLabel);
  setText($("loading-percent"),display.label);
  setText($("loading-time"),startupTimeText(p));
  setText($("loading-text"),message);
}
function startupWorkCount(phase:StartupPhase,coarseKeys:readonly string[],retainCoverage:boolean):StartupWorkCount|undefined{
  if(phase==="terrain"){
    const fine=wanted.map(t=>t.key),count=(keys:readonly string[])=>keys.filter(k=>tileCache.has(k)).length;
    const c=count(coarseKeys),f=count(fine);
    const coarse=retainCoverage||coarseKeys.length>0&&(!fine.length||c/coarseKeys.length>=f/fine.length);
    const keys=coarse?coarseKeys:fine;
    return {phase,key:keys.join("|"),done:coarse?c:f,total:keys.length,unit:coarse?"coverage patches":"detail tiles"};
  }
  if(phase==="detail"){
    const need=inspectionStartupDetail??wanted;
    return {phase,key:need.map(t=>t.key).join("|"),done:need.filter(t=>activeKeys.includes(t.key)).length,total:need.length,unit:"tiles"};
  }
}
function startupObservedWork(phase:StartupPhase,work:StartupWorkCount|undefined,residentRequest:ResidentQuery|undefined):StartupObservedWork|undefined{
  if(work?.phase===phase)return work;
  if(phase==="residents"){
    const batch=residentRequest&&[...residentBatches.values()].find(b=>b.job.key===residentRequest.key&&residentQueries.acceptsPreview(b.job.id,residentRequest.tick));
    if(batch)return {phase,done:batch.completed.size,total:batch.count,unit:"batches"};
  }
}
function startupPhaseMessage(p:StartupProgress,work:StartupWorkCount|undefined,
  startupDetailSettled:boolean,residentRequest:ResidentQuery|undefined,residentFactPending:boolean){
  switch(p.phase){
    case "workers":return "Starting terrain workers…";
    case "terrain":return work?.total?`Preparing terrain · ${work.done}/${work.total} ${work.unit}`:"Preparing terrain selection…";
    case "detail":return work?.total?`Refining required detail · ${work.done}/${work.total} tiles`:"Refining required detail…";
    case "residents":{
      const batch=residentRequest&&[...residentBatches.values()].find(b=>b.job.key===residentRequest.key&&residentQueries.acceptsPreview(b.job.id,residentRequest.tick));
      if(!batch||batch.unsent.size===batch.count)return "Waiting for resident workers…";
      const partial=residentQueries.current?.partial?residentQueries.current.residents.length:0;
      return `Gathering the townsfolk · ${batch.completed.size}/${batch.count} batches${partial?` · ${partial} facts received`:""}`;
    }
    case "inspection":return "Preparing first-person view…";
    default:return startupDetailSettled&&!residentFactPending?"Finalizing the first playable view…":"Preparing the first playable view…";
  }
}
let workerStartedAt = 0, workerStartupMs = 0, lastGenerationTiming: Record<string,number> = {};
// Fixed-size performance samples; percentile sorting occurs only in the on-demand state getter.
const frameIntervalSamples = new BoundedTimingSamples();
const cpuUpdateSamples = new BoundedTimingSamples();
// Observable CPU frame work and input callbacks, never inputs to SEED/Simulation.
const cpuFrameSamples = new BoundedTimingSamples();
const engineCpuUpdateSamples = new BoundedTimingSamples();
const cpuRenderSamples = new BoundedTimingSamples();
const inputHandlerSamples = new BoundedTimingSamples();
const drawCallSamples = new BoundedTimingSamples();
const gpuFrameSamples = new BoundedTimingSamples();
let rendererLossCount = 0;
/** Consecutive completed frames that submitted no draw calls while the world
 * claimed to be ready. A ready world that draws nothing shows only the clear
 * colour, i.e. the reported flat dark-green screen; tracking it makes that state
 * observable instead of silent. Presentation-only diagnostics. */
let blindFrameRun = 0, blindFrameReports = 0;
let lastBlindFrame: { at: number; backend: string; phase: string; tiles: number; pending: number } | undefined;
const measureInput = <T extends Event>(handler: (event: T) => void) => (event: T) => {
  const started = performance.now();
  try { handler(event); }
  finally { inputHandlerSamples.record(performance.now() - started); }
};
const workerGenerationSamples = new BoundedTimingSamples();
const workerPhaseSamples = new TileWorkerPhaseSamples();
const uploadSamples = new BoundedTimingSamples();
const residentPhaseTimings = new ResidentQueryPhaseSamples();
const residentPickSamples = new BoundedTimingSamples();
let firstResidentQueryOfferedAt: number | null = null;
let firstResidentFactMs: number | null = null;
let firstCoherentTerrainSinceWorkersMs: number | null = null;
let firstResidentOfferSinceWorkersMs: number | null = null;
let firstResidentDispatchSinceWorkersMs: number | null = null;
let maxGenerationReadyObserved = 0;
let surfaceDetail = 1;
let lodTransition: { oldKeys: string[]; newKeys: string[]; started: number } | undefined;
type CachedTile = {
  billboardInput?: BillboardInput;
  fpsForest?: {treeCount:number; replacement:pc.Entity; replacementBytes:number;contact?:TrunkContactReceipt;serial:number;mesh:pc.Mesh;fullIndices:number;trunks?:readonly FpsTrunkReceipt[]};
  fpsForestDeferred?: {serial:number;trunks:TrunkContactReceipt;fullIndices:number};
  noFpsForest?:boolean;
  inspectionSource?:InspectionTileSource;
  inspectionBorderTower?:TileGeometry["inspectionBorderTower"];
  inspectionBorderGate?:TileGeometry["inspectionBorderGate"];
  caveSource?:{data:TileGeometry;topVertices:number;bytes:number};
  kind: TileJobKind;
  tile: Tile;
  entity: pc.Entity;
  meshes: pc.Mesh[];
  used: number;
  bytes: number;
  serial: number;
  workerSeed?:string;
  nativeAdaptive?:boolean;
  chimneyMouths?:readonly ChimneyMouth[];
  streetlampPools?:{geometry:Uint32Array;mesh:pc.Mesh;anchors:readonly StreetlampPoolAnchor[];localKey:string;instance?:pc.MeshInstance};
  fieldCropFields?:Float64Array;
  marketDressing?:TileGeometry["marketDressing"]; poiDressing?:TileGeometry["poiDressing"];streetDressing?:TileGeometry["streetDressing"];civicDressing?:TileGeometry["civicDressing"];cafeDressing?:TileGeometry["cafeDressing"];frontageDressing?:readonly ResidenceFrontageReceipt[];orchardWorkArea?:OrchardWorkArea;
  residenceInteriorSources?: readonly ResidenceInteriorSource[];
  residenceDoorDetail?: Uint32Array;
  residenceDoorLeaves?:ReadonlyMap<string,Geometry>;
  residenceRoadSource?: {geometry:Geometry;ranges:readonly StructureSurfaceRange[]};
};
const tileCache = new Map<string, CachedTile>();
// One bounded interior at ordinary ground FPS. Evidence remains a local-only
// observer, never an on/off switch for the public feature.
const residenceLocalEvidence = location.hostname === "localhost" || location.hostname === "127.0.0.1";
// The authored Millwell pilot is available through ordinary play; its plan owns the exact seed and home scope.
let activePropsPilot:{id:string;serial:number;pilot:PropsPilot}|undefined;
// Private Millwell proof: a bounded cache for this campaign and room only.
// The save file holds state, not the event or the three rendered fragments.
let pilotFractureSession:{campaign:string;interior:string;values:Map<string,PilotFracture>}|undefined;
let lastPilotPushProbe:unknown;
// Only read-only camera inspection is exposed here. Authoritative
// passage for a resident remains separate from presentation.
let residenceCameraGrant: {source:ResidenceInteriorSource;actor:string|undefined;
  result:ReturnType<LazySimulation["residenceCameraAccess"]>}|undefined;
const residencePrewarm = new InteriorPrewarmResidency<ResidenceEntryPlan|{cave:CaveInteriorPlan}|{mine:MinePlan}|{stair:CaveInteriorPlan}>();
type CaveTarget={kind:UndergroundMouthKind;key:string;serial:number;frame:LocalRenderFrame;receipt:CaveMouthReceipt};
type CavePacket=NonNullable<ReturnType<typeof prepareCaveMouthPacket>>;
type CaveDraw={
  target:CaveTarget;plan:CaveInteriorPlan;packet:CavePacket; bytes:number;open:boolean;
  terrain:pc.MeshInstance;original:pc.Mesh;structure:pc.Mesh;
  terrainCut?:pc.Mesh;shell?:pc.Entity;mesh?:pc.Mesh;contact:CavePacket["first"]["contact"];themedSection:CavePacket["first"];
  routeFixtureDraw?:boolean;motion?:ReturnType<typeof cavePhysicalMovement>;currentSection:string;sectionSignature:string;sectionBytes:number;surfaceEntranceEndM?:number;mineLookout?:MineLookoutScope;
};
let pendingCaveDoor:CaveTarget|undefined, caveDraw:CaveDraw|undefined, caveFailure:CaveTarget|undefined;
let nextCaveSectionCheck=0,nextCavePacketAttempt=0,nextMineExtensionProbe=0,deepSurfacePaused=false;
let stairSkirtDraw:CaveDraw|undefined, stairSkirtRebase=-1;
let stairApertureDraw:CaveDraw|undefined,stairApertureRebase=-1;
const inactiveStairSkirt=new Float32Array(4);
let nextResidencePrewarmProbe = 0, residencePrewarmCompleted = 0;
let lastResidencePrewarm: { id: string; distanceSquaredM: number; storeys:number; stairs:number } | undefined;
let nextResidenceDrawAttempt=0, residenceDoorAction:HTMLButtonElement|undefined;
type ResidenceDoorIntent={key:string;id:string;serial:number;frame:LocalRenderFrame};
let pendingResidenceDoor:ResidenceDoorIntent|undefined;
let failedResidenceDraw:{intent:ResidenceDoorIntent;reason:string}|undefined;
let loggedResidenceFailure:{intent:ResidenceDoorIntent;reason:string}|undefined;
type ResidencePacket = NonNullable<ReturnType<typeof buildResidenceTileShell>>;
let residenceDraw: {key:string;serial:number;id:string;entity:pc.Entity;bytes:number;
  mesh:pc.Mesh;roomLeaves:ResidencePacket["mesh"]["roomLeaves"];geometry:Geometry;openedRooms:Set<string>;
  hinges:Map<string,{entity:pc.Entity;state:RoomHinge;portal:RoomPartition;width:number}>;
  exteriorHinge?:{entity:pc.Entity;state:RoomHinge;left:number;depth:number;width:number;contact:ReturnType<typeof prepareExteriorLeaf>;frame:LocalRenderFrame};
  placement:ResidencePacket["placement"]; room:readonly [number,number,number,number];plan:ResidencePacket["shell"];floorYM:number;road?:ResidenceRoadDraw|null;physicsProps?:ResidencePacket["physicsProps"];livedIn?:ResidencePacket["livedIn"];themed?:ThemedWorldSource;dressingStream?:{update:(point:{acrossM:number;inwardM:number;aboveFloorM:number},now:number,admit:boolean,night?:boolean)=>readonly ThemedWorldSource["props"][number][];activeRoom:(point:{acrossM:number;inwardM:number;aboveFloorM:number},night?:boolean)=>string|undefined;lightSwitches:()=>readonly {roomKey:string;label:string;enabled:boolean}[];lightChoices?:()=>ReadonlyMap<string,boolean>|undefined;setRoomLight:(key:string,enabled:boolean)=>boolean;hasEnabledLight:()=>boolean;groundFixtureRows?:(roomKey:string)=>readonly ResidenceDressingRuntimeReceipt[]|undefined;evidence:()=>unknown};roomLightAccess?:boolean;roomLightAppearance?:ReadOnlyResidenceLightAppearance;lightViewActor?:string;lightViewDebug?:boolean;doorSwitchPlans?:readonly DoorLightSwitch[];doorSwitchRetryAt?:number;doorSwitchDraw?:{entity:pc.Entity;mesh:pc.Mesh;geometry:ReturnType<typeof makeDoorSwitchGeometry>;signature:string};saveRoomLight?:(key:string,wasEnabled:boolean,enabled:boolean)=>void;themedPacket?:ResidencePacket;homeResidentPacket?:ResidencePacket}|undefined;
type ResidenceRoadDraw = { instance:pc.MeshInstance;original:pc.Mesh;replacement:pc.Mesh;
  bytes:number; triCount:number };
let residenceOpenDraw:{key:string;serial:number;id:string;mesh:pc.Mesh;original:Uint32Array;exclusiveDetailInstance?:pc.MeshInstance;road?:ResidenceRoadDraw;
  walk?:ReturnType<typeof buildResidenceWalkContact>;frame:LocalRenderFrame;debugOnly:boolean}|undefined;
const activeFpsForest = new Set<string>();
const deferredFpsForest = new Set<string>();
// Each mesh owns one index buffer; moving the primitive count only changes its
// one submitted draw. Shared coarse trees are an always-drawn prefix.
const fpsLeafyDensityEnds=new WeakMap<pc.Mesh,Uint32Array>();
const fpsForestPromotions=new Map<string,number>();
let leafyForestHaloCenter:Tile|undefined;
let foliageInspectionSelected=false;
let dogGameFeed:ReturnType<typeof createDogGameFeed>|undefined;
let wolfGame:ReturnType<typeof startCampaignWolves>|undefined;
let wolfWork:{lease:NativeEvidenceLease;worker:Worker | null}|undefined;
let wolfAuthorityWorker:Worker|undefined;
const WOLF_READY_NATIVE_LIMIT=2*1024*1024;
let wolfPreparedBytes=0, wolfForegroundReused=0, wolfPreparedEpoch="", wolfIdleView="", wolfIdleSince=0;
const wolfPrepared=new Map<string,(typeof uploads)[number]>();
const wolfRetainedBytes=()=>wolfPreparedBytes+(wolfGame?.controller.diagnostic().transport.bytes??0);
function clearWolfPrepared(){wolfPrepared.clear();wolfPreparedBytes=0;wolfPreparedEpoch=""}
function retainWolfPrepared(next:(typeof uploads)[number],worldEpoch:string){
  if(worldEpoch!==campaignIdentity?.id)return;
  if(wolfPreparedEpoch!==worldEpoch){clearWolfPrepared();wolfPreparedEpoch=worldEpoch}
  const bytes=estimateGeometryBytes(next.data);
  if(wolfPrepared.size>=24||wolfPreparedBytes+bytes>WOLF_READY_NATIVE_LIMIT)return;
  wolfPrepared.set(next.jobKey,next);wolfPreparedBytes+=bytes;
}
/**
 * Occupancy-gated window glow, one merged mesh per rendered tile. `key` is the
 * sorted set of lit building codes currently baked into the mesh, so a rebuild
 * only happens on a real change. Presentation only; occupancy comes from the
 * authoritative Simulation resident snapshot.
 */
const buildingGlowTiles = new Map<string, {
  buildings: readonly import("./geometry-core.ts").NightGlowBuilding[];
  entity: pc.Entity;
  meshKey?: string;
  meshBytes: number;
}>();
let buildingGlowKey = "",lastWindowInteriorView="";
type PaneCircuitRecord={signature:string;mapping:ReadonlyMap<string,string|undefined>;manual:ReadonlyMap<string,boolean>};
const knownPaneCircuits=new Map<string,PaneCircuitRecord>();
let paneCircuitScope="";
let paneCircuitLookups=new WeakMap<import("./geometry-core.ts").NightGlowBuilding,PaneCircuitRecord|undefined>();
const paneCircuitStorage=()=>{try{return globalThis.localStorage;}catch{return undefined;}};
const paneSignatures=new WeakMap<import("./geometry-core.ts").NightGlowBuilding,string>();
const paneSignature=(b:import("./geometry-core.ts").NightGlowBuilding)=>{
 const existing=paneSignatures.get(b);if(existing!==undefined)return existing;
 const signature=b.panes?.map(p=>[p.id,p.side,p.left,p.right,p.bottom,p.top].join(":")).join("|")??"";
 paneSignatures.set(b,signature);return signature;
};
let paneCircuitEvidence:readonly {owner:string;enabled:readonly string[];mapping:readonly [string,string|undefined][]}[]=[];

/**
 * Re-bake the occupancy-gated window glow. Runs on a coarse timer (not every
 * frame) and only rebuilds a tile when its lit-building set actually changed.
 * Unknown occupancy fails dark: no snapshot, no light.
 */
function refreshBuildingGlow(tick: number, uploadStarted: number) {
  if (!buildingGlowTiles.size&&!residenceDraw?.roomLightAppearance) return;
  const now = performance.now();
  // Detect an actual eye crossing the native opened shell before the normal
  // occupancy cadence. No new worker/geometry request and no extra draw.
  const draw=residenceDraw,owner=draw&&tileCache.get(draw.key),opened=residenceOpenDraw,current=inspection;
  const activeInterior=draw?.entity.enabled&&owner?.entity.enabled&&owner.serial===draw.serial&&owner.workerSeed===WORLD_SEED?draw.id:undefined;
  let interiorView:ReturnType<typeof interiorWindowViewOwner>;
  if(activeInterior&&draw&&opened&&current&&owner){
    const aperture=owner.residenceInteriorSources?.find(s=>s.interiorId===draw.id&&(s.hasWindowOpenings||s.hasUpperLeftWindowOpenings));
    if(aperture){
      const eye=inspectionViewPoint(current.frame,current.pose),eyeHeight=current.pose.crouched?INSPECTION_CROUCH.eyeHeightM:INSPECTION_BODY.eyeHeightM;
      interiorView=interiorWindowViewOwner(draw,opened,current.frame,draw.placement.fromWorld({...eye,y:current.pose.feet.y+eyeHeight}),draw.room,draw.plan.ceiling.yM);
    }
  }
  const interiorViewKey=interiorView?interiorView.key+"/"+interiorView.serial+"/"+interiorView.id:"";
  if(interiorViewKey===lastWindowInteriorView&&now-lastBuildingGlowCheck<400)return;
  lastWindowInteriorView=interiorViewKey;
  lastBuildingGlowCheck=now;
  const focusLon = flatToLonLat(view.x, view.z).lon,
    second = localSecondOfDay(tick, focusLon),
    night = isNightSecond(second),
    lightingPeriod = residenceLightingPeriod(second, eveningGlow),
    visible = tileLayerVisible("nightGlow"),
    residents = visible ? (residentQueries.current?.residents ?? []) : [],
    all: import("./geometry-core.ts").NightGlowBuilding[] = [],
    visibleTileKeys: string[] = [];
  if (visible) {
    for (const [jobKey, tile] of buildingGlowTiles) if (tile.entity.parent?.enabled) {
      visibleTileKeys.push(jobKey);
      all.push(...tile.buildings);
    }
  }
  // The actor query prioritizes people outside. Resolve each visible house’s
  // owner at the current Simulation tick, including accepted journeys.
  const activeOpen=opened&&opened.frame===inspection?.frame&&opened.id===activeInterior
    &&opened.serial===draw?.serial&&opened.key===draw?.key;
  const occupied=litBuildingCodes(residents,all,visible,code=>simulation.projectedResidentForHomeLight(code,tick));
  const appearance=draw?.roomLightAppearance;
  if(appearance)appearance.powered=Boolean(activeOpen&&opened.debugOnly&&appearance.interiorId===activeInterior&&debugMode.enabled&&
    readOnlyResidencePower(appearance,lightingPeriod,occupied,all.some(b=>b.code===appearance.interiorId&&b.ownerId===appearance.ownerId),
      code=>simulation.projectedResidentForHomeLight(code,tick)));
  const stream=activeOpen&&(draw?.roomLightAccess||appearance)?draw?.dressingStream:undefined;
  // A generated native home uses its actual pane circuits. Unopened homes
  // retain the existing occupied facade fallback. Mapping is built once for
  // the exact installed shell and only recent interacted homes are retained.
  const switches=stream?.lightSwitches(),manual=stream?.lightChoices?.(),scope=(campaignIdentity?.id??"session")+"/"+WORLD_SEED;
  if(scope!==paneCircuitScope){knownPaneCircuits.clear();paneCircuitLookups=new WeakMap();paneCircuitScope=scope;}
  if(manual&&draw&&activeInterior&&owner){
    const building=buildingGlowTiles.get(draw.key)?.buildings.find(b=>b.code===activeInterior),
      nativeSource=owner.residenceInteriorSources?.find(s=>s.interiorId===activeInterior&&ordinaryResidenceLightOwner(s));
    if(building?.panes&&nativeSource){
      const signature=paneSignature(building),old=knownPaneCircuits.get(building.code);
      let mapping=old?.signature===signature?old.mapping:undefined;
      if(!mapping&&validPaneGlowRanges(building.panes,building.geometry,"solid")&&
        (!building.interiorGeometry||validPaneGlowRanges(building.panes,building.interiorGeometry,"spill"))){
        const packet={shell:draw.plan},rooms=[...residenceDressingRooms(packet,draw.id),...residenceCirculationLightRooms(packet,draw.id)];
        const p=residencePaneCircuitPlan({width:2*nativeSource.halfWidthM,depth:2*nativeSource.halfDepthM,
          height:nativeSource.authoredWallHeightM??0,storeys:nativeSource.authoredStoreys??1,thickness:RESIDENCE_OUTER_THICKNESS_M,windows:[...building.panes]},rooms);
        if(p)mapping=new Map(p.map(row=>[row.paneId,row.roomKey]));
      }
      if(mapping){
        knownPaneCircuits.delete(building.code);const currentRecord={signature,mapping,manual};knownPaneCircuits.set(building.code,currentRecord);paneCircuitLookups.set(building,currentRecord);
        if(knownPaneCircuits.size>48)knownPaneCircuits.delete(knownPaneCircuits.keys().next().value!);
      }
    }
  }
  const lit=new Set(occupiedWindowCircuitGate(occupied,activeInterior,switches?.length?switches.some(s=>s.enabled):null,lightingPeriod));
  const masks=new Map<string,ReadonlySet<string>>(),activeSwitches=new Map(switches?.map(s=>[s.roomKey,s.enabled])??[]);
  const localPaneEvidence: {owner:string;enabled:readonly string[];mapping:readonly [string,string|undefined][]}[]=[];
  for(const building of all){
    let record=knownPaneCircuits.get(building.code);
    // Only visible native building records, once per emitted geometry instance.
    // Missing or stale cache is not regenerated by an exterior query.
    if(!record&&building.panes&&campaignIdentity?.seed===WORLD_SEED){
      if(paneCircuitLookups.has(building))record=paneCircuitLookups.get(building);
      else{
        record=readSwitchedPaneCircuits(paneCircuitStorage(),{campaign:campaignIdentity.id,seed:WORLD_SEED,owner:building.code},building,paneSignature(building));
        paneCircuitLookups.set(building,record);
      }
      if(record){
        knownPaneCircuits.set(building.code,record);
        if(knownPaneCircuits.size>48)knownPaneCircuits.delete(knownPaneCircuits.keys().next().value!);
      }
    }
    if(!record||!building.panes||record.signature!==paneSignature(building))continue;
    const enabled=new Set<string>(),current=building.code===activeInterior&&Boolean(manual&&switches?.length);
    for(const [pane,circuit] of record.mapping)if(circuit&&((current?activeSwitches.get(circuit):record.manual.get(circuit))??occupied.has(building.code)))enabled.add(pane);
    masks.set(building.code,enabled);
    if(residenceLocalEvidence)localPaneEvidence.push({owner:building.code,enabled:[...enabled],mapping:[...record.mapping]});
    if(enabled.size)lit.add(building.code);else lit.delete(building.code);
  }
  if(residenceLocalEvidence)paneCircuitEvidence=localPaneEvidence;
  const masksKey=[...masks].map(([id,panes])=>[id,[...panes].join(",")].join(":")).sort().join("|");
  const key = `${lightingPeriod ? "l" : "d"}/${night ? "n" : "d"}/${visible ? "v" : "h"}/${buildingGlowTiles.size}/${visibleTileKeys.join(",")}/${litSetKey(lit)}/${activeInterior ?? ""}/${interiorViewKey}/${masksKey}`;
  if (key === buildingGlowKey) return;
  let rendered = 0, pendingUpload = false;
  let memory: ReturnType<typeof terrainAdmissionEstimate> | undefined;
  const byCode = residenceLocalEvidence ? new Map<string, "spill"|"solid">() : undefined;
  for (const [jobKey, tile] of buildingGlowTiles) {
    const parent = tile.entity.parent, owner = tileCache.get(jobKey);
    if (!parent) { buildingGlowTiles.delete(jobKey); continue; }
    if (!owner || parent !== owner.entity) continue;
    const clearMesh = () => {
      tile.entity.enabled = false;
      if (!tile.meshBytes) return;
      // The render component destroys its sole MeshInstance, which releases
      // the final reference and destroys the underlying mesh and GPU buffers.
      tile.entity.render!.meshInstances = [];
      owner.bytes -= tile.meshBytes;
      cachedGeometryBytes -= tile.meshBytes;
      if (memory) {
        memory.cpuBytes -= tile.meshBytes;
        memory.gpuBytes -= tile.meshBytes;
      }
      tile.meshBytes = 0;
    };
    const shown = Boolean(visible && owner.entity.enabled);
    const tileLit = shown ? lit : EMPTY_LIT_BUILDINGS;
    const interiorViewCode=interiorView?.key===jobKey&&owner.serial===interiorView.serial?interiorView.id:undefined;
    const meshKeyBase = occupiedWindowTileKey(tile.buildings, tileLit, activeInterior,interiorViewCode);
    const localMasks=tile.buildings.filter(b=>tileLit.has(b.code)&&masks.has(b.code)).map(b=>[b.code,[...masks.get(b.code)!].join(",")]);
    const meshKey=localMasks.length?meshKeyBase+JSON.stringify(localMasks):meshKeyBase;
    if (tile.meshKey !== meshKey) {
      clearMesh(); // Never leave an old glow active while a new mode waits.
      tile.meshKey = undefined;
      if (meshKey === "[]") {
        tile.meshKey = meshKey;
        continue;
      }
      if (uploadsThisFrame >= streamingBudget.maxUploadsPerFrame ||
          (uploadsThisFrame > 0 && performance.now() - uploadStarted > UPLOAD_FRAME_BUDGET_MS)) {
        pendingUpload = true;
        continue;
      }
      const merged = mergeGlowGeometry(tile.buildings.flatMap(building => {
        const mask=masks.get(building.code);
        const selected=mask&&tileLit.has(building.code)?
          selectPaneGlow(building,building.code===activeInterior&&building.interiorGeometry?"spill":"solid",mask,building.code===interiorViewCode):
          occupiedWindowGeometry(building,tileLit,activeInterior,interiorViewCode);
        return selected ? [selected] : [];
      }));
      if (!merged) { tile.meshKey = meshKey; continue; }
      const bytes = estimateGeometryBytes({ glow: merged });
      memory ??= terrainAdmissionEstimate();
      if (!streamingMemoryReservationFits(memory.cpuBytes, memory.gpuBytes, 2 * bytes, streamingBudget)) {
        pendingUpload = true;
        continue;
      }
      const mesh = new pc.Mesh(app.graphicsDevice);
      mesh.setPositions(merged.positions);
      mesh.setNormals(merged.normals);
      mesh.setColors32(merged.colors);
      mesh.setIndices(merged.indices);
      mesh.update(pc.PRIMITIVE_TRIANGLES);
      tile.entity.render!.meshInstances = [new pc.MeshInstance(mesh, nightGlowMaterial!)];
      tile.entity.enabled = true;
      tile.meshKey = meshKey;
      tile.meshBytes = bytes;
      owner.bytes += bytes;
      cachedGeometryBytes += bytes;
      memory.cpuBytes += bytes;
      memory.gpuBytes += bytes;
      uploadsThisFrame++;
      maxUploadsPerFrame = Math.max(maxUploadsPerFrame, uploadsThisFrame);
    }
    if (!tile.entity.enabled || !shown) continue;
    rendered++;
    if (byCode) for (const building of tile.buildings) {
      if (!tileLit.has(building.code)) continue;
      if (building.code === activeInterior && building.interiorGeometry) byCode.set(building.code, "spill");
      else if (!byCode.has(building.code)) byCode.set(building.code, "solid");
    }
  }
  buildingGlowKey = pendingUpload ? "" : key;
  buildingGlowStats = { lit: lit.size, rendered, tiles: buildingGlowTiles.size, night, codes: [...lit].sort() };
  buildingGlowEvidence = all.filter((building) => lit.has(building.code))
    .map(({ code, kind, x, z }) => {
      const mode = byCode?.get(code);
      return { code, kind, x, z, ...(mode ? { mode } : {}) };
    });
}
const EMPTY_LIT_BUILDINGS: ReadonlySet<string> = new Set();
let lastBuildingGlowCheck = 0;
/** Read-only evidence counters for the current gated window glow. */
let buildingGlowStats = { lit: 0, rendered: 0, tiles: 0, night: false, codes: [] as string[] };
/** Read-only list of currently lit buildings (code + canonical source point). */
let buildingGlowEvidence: { code: string; kind: string; x: number; z: number; mode?: "spill" | "solid" }[] = [];
let revision = 0,
  inFlight = 0,
  selectionDirty = true,
  cacheHits = 0,
  cacheMisses = 0,
  evictions = 0,
  /** Real trim passes that actually released reusable cache (WP-S009-003-001). */
  cacheTrimEvents = 0,
  cacheTrimmedBytes = 0,
  /** High-water mark of the combined CPU+GPU pressure the trim policy sees. */
  peakCachePressureBytes = 0,
  cachedGeometryBytes = 0,
  meshGroupUploads = 0, detailGenerationJobs = 0, coverageGenerationJobs = 0,
  uploadsThisFrame = 0,
  maxUploadsPerFrame = 0,
  poleStopCount = 0;
/** Tile-generation worker pool size: one worker per spare core (see generationWorkerCount). */
const deviceMemoryGB = (navigator as { deviceMemory?: number }).deviceMemory;
const generationWorkers = generationWorkerCount(navigator.hardwareConcurrency, deviceMemoryGB);
let streamingBudget: StreamingBudget = streamingBudgetForPool(innerWidth, innerHeight, generationWorkers, deviceMemoryGB);
let poleLimit: "north" | "south" | null = null,
  poleLimitUntil = 0;
const previousWantedKeys = new Set<string>();
const pending = new Set<string>();
// Screenshot-tool-only: keep game/Simulation rendering live while deferring
// background GPU buffer churn during a bounded real WebGPU readback.
let captureStreamingQuiesced = false;
// Disposable map-Hero vegetation preparation is accounted independently of terrain and player saves.
let billboardWarmBytes=()=>0, releaseBillboardWarm=()=>{};
 // Camera-only label for a real validated SEED owned home; never a world actor or collision.
 let focusedOwnedDoorPin: OwnedDoorViewPin | undefined;
const uploads: {
  workerSeed?:string;
  natural?:Readonly<{replaced:boolean;surfaceVertices?:number}>;
  kind: TileJobKind;
  jobKey: string;
  tile: Tile;
  data: TileGeometry;
  precision: PatchConversionStats;
}[] = [];
/** Tile-generation worker pool: one worker per spare core (see generationWorkerCount). */
// How far a worker's genuine actor facts may trail Fantasy Time and still describe
// the same part of the day. This was `TIME_SCALE * 2`: one tick is one fantasy
// second and the world runs 24 ticks per real second, so that bound was 48 fantasy
// seconds, i.e. TWO real seconds of worker latency. Measured on this machine, one
// cold actor query needed 39.8 s inside the worker and 59.5 s round trip, about
// 1,400 fantasy ticks: no cold result could ever be admitted, so a close-up kept
// only partial actors on screen and reported residents pending forever. Re-admit
// within the interval the presentation layer already guarantees it can represent
// honestly (residentSnapshotDisplayTick re-derives beyond it), not a bound the
// slowest supported device can never satisfy.
const residentQueries = new ResidentQueryQueue(RESIDENT_SNAPSHOT_MAX_LAG_TICKS, TIME_SCALE);
const residentOrder = new Map(places.map(place => [place.id, residentOrderFor(place)]));
const residentPlacesById = new Map(places.map(place => [place.id, place]));
// Preserve a complete source-space search window across small camera pans.
// Camera motion changes presentation only, never SEED or the query's authority.
let residentSearchWindow: Omit<ResidentQuery, "tick"> | undefined;
// Resident index construction is cold and expensive: reuse its owning worker.
const warmedResidentWorkers = new Set<number>();
let residentResultReady = () => {};
function npcListIsOpen(): boolean {
  return !$("region-panel").classList.contains("minimized") && !$("region-pane-npcs").hidden;
}

function residentInspectorIsOpen(): boolean {
  return npcListIsOpen() || !$("travel-panel").hidden;
}

function residentRequestForView(tick: number, limit: number, actors: boolean): ResidentQuery | undefined {
  // A FPS session owns its physical pose independently of the last map camera
  // anchor. Keep all resident queries on the same true source as terrain/props.
  const point=inspection?inspectionViewPoint(inspection.frame,inspection.pose):view;
  const place = nearestPlace(point.x,point.z);
  if (!place) return;
  const bounds = viewBounds(view), lonScale = Math.max(.02, Math.abs(Math.cos(flatToLonLat(point.x,point.z).lat))),
    radius = Math.hypot(bounds.rx / lonScale, bounds.rz) * 1.1,
    // Retain the existing native close-actor radius (not the 1000m terrain
    // setting), but prioritize the actual FPS horizontal lens and physical yaw.
    viewport = actors ? inspection
      ? residentFpsViewport(point,inspection.pose.yaw,radius,inspectionVerticalFov(inspection.touch,view.aspect),view.aspect)
      : { x:view.x,z:view.z,halfWidth:view.halfHeight*view.aspect,
          halfDepth:view.halfHeight/Math.sin(view.elevationAngle??cameraElevationForHalfHeight(view.halfHeight)),yaw:view.yaw }
      : undefined,
    viewportRadius = inspection?radius*.95:Math.hypot(view.halfHeight * view.aspect,
      view.halfHeight / Math.sin(view.elevationAngle ?? cameraElevationForHalfHeight(view.halfHeight))) / lonScale * 1.1;
  residentSearchWindow = residentViewSearchWindow(residentSearchWindow,
    { placeCode:place.code,x:point.x,z:point.z,radius,limit,actors,viewport },viewportRadius);
  return { ...residentSearchWindow, tick };
}
function offerResidentQuery(query: ResidentQuery) {
  simulation.retargetLocalResidentAuthority(query.key,{x:query.viewport?.x??query.x,z:query.viewport?.z??query.z});
  const now = performance.now();
  if (firstResidentQueryOfferedAt === null) firstResidentQueryOfferedAt = now;
  if (firstResidentOfferSinceWorkersMs === null) firstResidentOfferSinceWorkersMs = now - workerStartedAt;
  residentPhaseTimings.offer(query.key, now);
  // A first look at a view asks for a small crowd (fast), because every later query
  // of the same view is warm and can fill the street in within a frame or two. A view
  // that already has a settled answer asks for the full budget directly.
  const evaluations = residentQueries.current?.key === query.key
    ? RESIDENT_ACTOR_SCAN_BUDGET : RESIDENT_ACTOR_FIRST_LOOK_BUDGET;
  residentQueries.offer({
    ...query,
    ...(query.actors ? { actorBudget: query.viewport
      ? { evaluations, viewport: query.viewport } : evaluations } : {}),
  });
}
type ResidentBatch = {
  job: ResidentQueryJob; unsent: Set<number>; assignments: Map<number, number>;
  results: ResidentQueryResult[]; completed: Set<number>; count: number;
  dispatchedAtMs: number;
  authority:Map<number,{capture:CapturedResidentAuthority;job:ResidentQueryJob;revision:number}>;
  policyShards:Set<number>;
  authorityRejected?:boolean;
};
let residentAuthorityHost: {
 capture:(job:ResidentQueryJob)=>{capture:CapturedResidentAuthority;revision:number;transport:ResidentWorkerAuthority}|null;
 accept:(capture:CapturedResidentAuthority,job:ResidentQueryJob,revision:number)=>boolean;
}|undefined;
function residentBatchAuthorityCurrent(batch:ResidentBatch,shard:number,used:boolean){
 if(batch.authorityRejected)return false;
 if(!used&&!batch.policyShards.has(shard))return true;
 const saved=batch.authority.get(shard);
 if(used&&saved&&residentAuthorityHost?.accept(saved.capture,saved.job,saved.revision)){
   batch.policyShards.add(shard);
   simulation.setLocalResidentAuthority({key:batch.job.key,tick:batch.job.tick,classify:saved.capture.classify,
     closureIds:owner=>saved.capture.closures.find(row=>row.owner===owner)?.entities,
     player:{x:saved.job.viewport?.x??saved.job.x,z:saved.job.viewport?.z??saved.job.z}});
   return true;
 }
 batch.authorityRejected=true;
 residentQueries.invalidateAuthority(batch.job.id);
 simulation.clearLocalResidentAuthority(batch.job.key);
 return false;
}
const residentBatches = new Map<number, ResidentBatch>();
/** Tiles, ready uploads and active resident shards share the same device admission. */
const residentRunningWorkers = () => activeResidentWorkers(residentBatches.values());
const generationReadyInUse = () => inFlight + uploads.length + residentRunningWorkers();
function dispatchResidentQuery() {
  // One resident worker may overlap an already-running mandatory terrain job.
  // Without an active terrain worker, preserve the original spare-worker/slot
  // reservation. Only one pre-ready resident batch can run at a time; actor
  // facts are never shown before coherent terrain or used as world authority.
  const early = !ready && residentBatches.size === 0 && residentColdQueryCanStart(
    selectionDirty, view.halfHeight, idleWorkers.length,
    generationReadyInUse(), generationLimit(), inFlight);
  if (!residentDispatchAllowed(selectionDirty, ready, idleWorkers.length, residentBatches.size > 0) && !early) return;
  if (!selectionDirty && (ready || early)) {
    // Terrain that the view still needs outranks a resident query for the last idle worker.
    const terrainOutstanding = !early && nextForegroundTerrainJob(tileAt(0, 0, 0), wanted, coverageTiles,
        { has: (key: string) => tileCache.has(key) || pending.has(key) }, Boolean(inspection&&!inspection.touch)) !== undefined,
      available = early ? 1 : residentMayTakeIdleWorker(idleWorkers.length, terrainOutstanding) ? generationLimit() - generationReadyInUse() : 0;
    if (available > 0) {
      const job = residentQueries.take(true);
      if (job) {
        const selected = residentWorkerShardPlan(
          idleWorkers.map(worker => workers.indexOf(worker)), warmedResidentWorkers, !!job.actors,
        ).slice(0, available);
        const shards = selected.map((shard, shardIndex) => ({ workerId: shard.workerId, shardIndex }));
        const count = shards.length, now = performance.now();
        if (firstResidentDispatchSinceWorkersMs === null) firstResidentDispatchSinceWorkersMs = now - workerStartedAt;
        residentPhaseTimings.dispatch(job.id, job.key, now);
        residentBatches.set(job.id, { job, count, dispatchedAtMs: now,
          unsent: new Set(shards.map(shard => shard.workerId)),
          assignments: new Map(shards.map(shard => [shard.workerId, shard.shardIndex])),
          results: [], completed: new Set(),authority:new Map(),policyShards:new Set() });
      }
    }
  }
  // Late obsolete responses cannot become visible; newer unsent shards
  // take priority without interrupting an occupied worker.
  for (let index = idleWorkers.length - 1; index >= 0; index--) {
    const worker = idleWorkers[index], workerId = workers.indexOf(worker);
    let batch: ResidentBatch | undefined;
    for (const candidate of residentBatches.values())
      if (candidate.unsent.has(workerId)) batch = candidate;
    if (!batch) continue;
    batch.unsent.delete(workerId);
    idleWorkers.splice(index, 1);
    // Explicit capture URL only; ordinary play never runs route-probe counters.
    const job:ResidentQueryJob={...batch.job,
      routeProbes:new URLSearchParams(window.location.search).has("resident-route-probes"),
      mainSentEpochMs:performance.timeOrigin+performance.now(),shard:{index:batch.assignments.get(workerId)!,count:batch.count}};
    const authority=batch.authorityRejected?null:residentAuthorityHost?.capture(job);
    if(authority){
      batch.authority.set(job.shard!.index,{capture:authority.capture,job,revision:authority.revision});
      job.authority=authority.transport;
    }
    worker.postMessage(job);
  }
  maxGenerationReadyObserved = Math.max(maxGenerationReadyObserved, generationReadyInUse());
}
const workers: Worker[] = [], idleWorkers: Worker[] = [], continuityBytesByWorker = new Map<Worker, number>();
let readyWorkers = 0;
/** The seed each worker reported building, by worker; diagnostic proof that workers share the page's world. */
const workerSeeds = new Map<string, unknown>();
const workerClockOrigins = new Map<string, number>();
/** Shared device-class admission for tile generation + meshes awaiting upload. */
const generationLimit = () => streamingBudget.generationReady;
const layers = { structures: true, nature: true, grid: false };
let settlementDetailVisible = scaleValueForHalfHeight(view.halfHeight) < SETTLEMENT_ICON_FROM_SCALE;
let smallDetailsVisible = settlementSmallDetailsVisible(scaleValueForHalfHeight(view.halfHeight));
let forestBodiesVisible = forestBodiesVisibleAtScale(scaleValueForHalfHeight(view.halfHeight));
let closeLightingVisible = closeLightingEnabled(scaleValueForHalfHeight(view.halfHeight));
const pressed = new Set<string>();
const simulation = new LazySimulation();
// Initial first-person presentation does not require browser input capture.
// Touch-primary phones never request pointer lock.
const inspectionInputSupported = typeof canvas.requestPointerLock === "function" &&
  matchMedia("(pointer:fine) and (hover:hover)").matches;
const phoneInspectionSupported=touchInspectionPhone(matchMedia("(pointer:coarse)").matches,
  navigator.maxTouchPoints,screen.width,screen.height,"ontouchstart" in window);
let tvEnabled=detectTvRemote(navigator.userAgent);
try{const saved=localStorage.getItem("advisor-tv-remote");if(saved==="on"||saved==="off")tvEnabled=saved==="on";}catch{}
const tvRemote=createTvRemoteInput();
let tvControls:ReturnType<typeof mountTvRemote>|undefined;
let inspectionDetail = inspectionInputSupported||phoneInspectionSupported||tvEnabled ? createInspectionDetailCache() : undefined;
const touchInspectionInput=createTouchInspectionInput();
let touchInspectionHud:ReturnType<typeof mountTouchInspection>|undefined;
let touchInspectionRequested=false, inspectionEntryRetryAt=0, touchInspectionFov:number|undefined;
let startupInspectionPending=false, desktopInspectionFov:number|undefined;
let vrInspection:ReturnType<typeof mountVrInspection>|undefined,vrPreparationRequested=false;
let gameplayInputOpen=false,bootOverlayClear=false,clearGameplayMapGesture:(()=>void)|undefined;
function gameplayHealthy(){
  return ready&&staleRecoveryReadyConfirmed&&!errorText&&rendererState.phase==="ready"&&
    document.documentElement.dataset.advisorShell==="ready"&&(!document.hidden||!!vrInspection?.busy);
}
// Event handlers may only consume the gate opened by a genuine update;
// recovery/visibility changes are checked live even between updates.
function gameplayCanUse(){
  const loading=$("loading");
  return gameplayInputOpen&&gameplayHealthy()&&(loading.hidden||loading.classList.contains("done"));
}
function syncGameplayGate(){
  const loading=$("loading"),done=loading.classList.contains("done");
  if(!done&&!loading.hidden||!gameplayHealthy())bootOverlayClear=false;
  if(gameplayHealthy()&&!bootOverlayClear){
    if(loading.hidden)bootOverlayClear=true;
    else if(done){
      // Only during the real fade, never an extra timer or a per-frame
      // layout read after the overlay has fully cleared.
      const style=getComputedStyle(loading);
      bootOverlayClear=Number(style.opacity)===0&&style.pointerEvents==="none";
    }
  }
  const next=bootGameplayReady({genuineReady:staleRecoveryReadyConfirmed&&ready,rendererReady:rendererState.phase==="ready"&&!errorText,
    shellHealthy:document.documentElement.dataset.advisorShell==="ready",pageAvailable:!document.hidden||!!vrInspection?.busy,
    overlayHidden:loading.hidden,overlayDone:done,
    overlayOpacity:bootOverlayClear?0:1,overlayPointerEvents:bootOverlayClear?"none":"auto"});
  if(next===gameplayInputOpen)return;
  gameplayInputOpen=next;document.documentElement.dataset.advisorGameplay=next?"ready":"blocked";
  if(!next){
    pressed.clear();inspectionInput.clear();touchInspectionHud?.show(false);tvRemote.clear();clearGameplayMapGesture?.();
    residentPickGeneration++;closeDirectResidentTalk?.();
    if(vrInspection?.busy)vrInspection.stop("World not available.");
  }else{
    touchInspectionHud?.show(!!inspection?.touch&&!tvEnabled&&!vrInspection?.busy);
    if(tvEnabled&&inspection)canvas.focus({preventScroll:true});
  }
  vrInspection?.sync();
}

const inspectionControlsHint="Inspection mode · WASD / mouse · Shift sprint · Space jump · Alt crouch · P graphics · Scroll out or Esc";
const inspectionCaptureHint="Click the view to enable mouse look · Scroll out or Esc for the map";
function touchInspectionBlocked(){
  return document.hidden||!!document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])');
}
function touchInspectionPermitted(){
  return (phoneInspectionSupported||tvEnabled)&&touchInspectionRequested&&!touchInspectionBlocked()&&
    rendererState.phase!=="lost";
}
let inspectionCachedSourceBytes=0;
const inspectionBytes=()=>inspectionCachedSourceBytes+(inspectionDetail?.indexedBytes??0);
const inspectionProtectedTiles = new Set<string>();
type InspectionSession={touch?:boolean;frame:LocalRenderFrame;native:ReturnType<typeof createInspectionNativeWorld>;world:InspectionCollision;pose:InspectionPose;motionSeconds:number;movementSeconds:number};
let inspection:InspectionSession|undefined, inspectionPending:InspectionSession|undefined;
let inspectionPlanAnchor:InspectionPose|undefined, inspectionArmed=false, inspectionLookSamples=0;
let inspectionLock:ReturnType<typeof createInspectionLock>|undefined;
let inspectionHint:HTMLElement|undefined;
const inspectionInput=createInspectionInput();
let inspectionFocusKeys:string[]=[];
let inspectionEntryProbe:{x:number;z:number;plan:ReturnType<typeof inspectionEntryPlanAt>}|undefined;
let residenceEntryReceipts:InspectionDoorCandidateReceipt[]|undefined;
const inspectionAtLimit=()=>view.halfHeight<=MIN_HALF_HEIGHT+1e-8&&!bridgeInspectionAngle&&projectionTransition<=.001;
function showInspectionHint(text:string){
  if(inspectionHint){inspectionHint.textContent=text;inspectionHint.hidden=!text;}
}
function clearInspectionEntry(){
  inspectionArmed=false;
  inspectionPending=undefined;
  if(inspectionEntryProbe?.plan.kind==="door")selectionDirty=true;
  inspectionEntryProbe=undefined;
  showInspectionHint("");
}
function offerInspection(touch=false, startup=false){
  const detail=inspectionDetail;
  if(!detail||inspection||!inspectionAtLimit()||
    (touch?!touchInspectionPermitted():!(startup&&vrPreparationRequested&&rendererState.immersiveVrSupport)&&(!inspectionLock||inspectionLock.phase!=="map")))return;
  if(!touch)inspectionArmed=true;
  if(inspectionEntryProbe?.x!==view.x||inspectionEntryProbe?.z!==view.z)
    inspectionEntryProbe={x:view.x,z:view.z,plan:inspectionEntryPlanAt(view)};
  const {plan}=inspectionEntryProbe;
  if(plan.kind==="unavailable"){
    showInspectionHint("No safe outside entrance here. Zoom out to choose another spot.");
    return "unavailable";
  }
  const required=plan.kind==="door"?plan.tiles.map(tile=>tile.key):inspectionFocusKeys;
  if(!ready||!required.length||
      required.some(key=>{const row=tileCache.get(key);return !row?.entity.enabled||!detail.get(key,row.serial);})) {
    if(plan.kind==="door"&&required.some(key=>!inspectionProtectedTiles.has(key)))selectionDirty=true;
    showInspectionHint(touch
      ?(plan.kind==="door"?"Preparing ground outside the entrance…":"Preparing nearby ground…")
      :(plan.kind==="door"?"Preparing ground outside the entrance… Click the map when ready.":"Preparing nearby ground… Click the map to enter when ready."));
    return;
  }
  const frame=new LocalRenderFrame(view.x,view.z);
  let entered = false;
  // Stock leaf exclusion and rotated replacement share one proof. If the
  // rendered owner/frame/revision goes stale, the original native leaf wins.
  const activeEntrance=()=>{
    const open=residenceOpenDraw,draw=residenceDraw,owner=open&&tileCache.get(open.key),hinge=draw?.exteriorHinge;
    if(!open||!draw||!hinge?.entity.enabled||hinge.frame!==frame||open.frame!==frame||open.id!==draw.id||
       open.key!==draw.key||open.serial!==draw.serial||owner?.serial!==open.serial||!draw.entity.enabled||
       !owner.entity.enabled||owner.workerSeed!==WORLD_SEED||!owner.entity.findByName("detail")?.enabled||
       !detail.get(open.key,open.serial))return;
    if(open.exclusiveDetailInstance){
      const detailEntity=owner.entity.findByName("detail") as pc.Entity|null;
      const instances=detailEntity?.render?.meshInstances;
      if(instances?.length!==1||instances[0]!==open.exclusiveDetailInstance||
         instances[0].mesh!==open.mesh||instances[0].visible!==false||
         open.mesh.primitive[0]?.base!==0||open.mesh.primitive[0]?.count!==open.original.length)return;
    }
    return {open,hinge};
  };
  const native=createInspectionNativeWorld({
    frame, tileAtSource:p=>inspectionTile(p.x,p.z), neighbourhood:inspectionHalo,
    index(tile){
      const r=tileCache.get(tile.key);
      if((r?.inspectionBorderTower||r?.inspectionBorderGate)&&!r.entity.findByName("structures")?.enabled)return;
      if(caveDraw?.open&&caveDraw.target.key===tile.key&&currentCaveDraw(frame)===caveDraw)
        return caveDraw.packet.collision;
      return r?.entity.enabled&&r.kind==="detail"&&r.tile.size===2&&r.workerSeed===WORLD_SEED
        ? detail.get(tile.key,r.serial):undefined;
    },
    presentedNatureSolids(tile,transform,bounds){
      // Only the live native close replacement receives physical contacts.
      // Culling between map, mid, and close cannot leave an invisible wall.
      if(currentCaveDraw(frame)?.motion?.currentSide()==="underground")return [];
      const record=tileCache.get(tile.key),close=record?.fpsForest;
      if(!record||!close?.contact||record.kind!=="detail"||record.workerSeed!==WORLD_SEED||record.tile.size!==2)return [];
      const instance=close.replacement.render?.meshInstances[0],mesh=instance?.mesh,primitive=mesh?.primitive[0];
      return presentedFpsTrunkSolids({receipt:close.contact,serial:close.serial,currentSerial:record.serial,mesh:close.mesh,currentMesh:mesh??undefined,
        enabled:Boolean(record.entity.enabled&&close.replacement.enabled&&close.replacement.render?.enabled&&instance?.visible),
        primitiveBase:primitive?.base??-1,visibleIndices:primitive?.count??-1,fullIndices:close.fullIndices},transform,bounds);
    },
    openResidenceLeaf(tile,id){
      const active=activeEntrance();
      return Boolean(active&&active.open.key===tile.key&&active.open.id===id);
    },
    activeResidenceLeaf(bounds){
      const active=activeEntrance();
      return active?active.hinge.contact.solidsAt(active.hinge.state.angle,bounds):[];
    },
    activeResidence(){
      const open=residenceOpenDraw,draw=residenceDraw;
      if(!open?.walk||!draw||open.frame!==frame||
        open.key!==draw.key||open.id!==draw.id||open.serial!==draw.serial||!draw.entity.enabled)return;
      const owner=tileCache.get(open.key);
      if(owner?.serial!==open.serial||!owner.entity.enabled||owner.workerSeed!==WORLD_SEED||
        !owner.entity.findByName("detail")?.enabled||!detail.get(open.key,open.serial))return;
      return open.walk;
    },
    stackedStructure(p){
      const tile=inspectionTile(p.x,p.z),row=tile&&tileCache.get(tile.key),r=row?.inspectionBorderTower;
      if(!tile||!r||r.nativeOwner!==tile.key||!row?.entity.enabled||row.kind!=="detail"||row.tile.size!==2||
        row.workerSeed!==WORLD_SEED||!row.entity.findByName("structures")?.enabled||!detail.get(tile.key,row.serial)||
        !borderTowerOwnsPoint(r,p.x,p.z)&&!borderTowerDoorApproach(r,p.x,p.z))return;
      return {owner:r.id,tileKey:r.nativeOwner,foundationYM:r.foundationYM,inside:borderTowerOwnsPoint(r,p.x,p.z)};
    },
    classifySupport(p){
      const s=finalSurfaceAt(p.x,p.z);
      if(!s.walkable){
        if(!entered || s.water.kind!=="none" || s.deckHeight!==null || s.groundMaterial!=="Road")return;
        const heightM=inspectionDryBridgeLandingHeightAt(p.x,p.z);
        if(heightM!==undefined)return {kind:"dryBridgeLanding",heightM};
        return;
      }
      const dry=s.water.kind==="none";
      if(s.deckHeight===null)return dry?{kind:"dry"}:undefined;
      if(entered&&s.traversal==="bridge"&&s.deckOwnerIds.length)
        return {kind:"bridge",heightM:s.deckHeight,owners:s.deckOwnerIds,
          dryLanding:dry&&s.groundMaterial==="Road"&&Math.abs(s.groundHeight-s.deckHeight)<=.15};
    },
  });
  const active=()=>currentCaveDraw(frame)?.open?(currentCaveDraw(frame)?.motion?.world??native):native;
  const world:InspectionCollision={
    ground:(x,z,r,y)=>active().ground(x,z,r,y),
    clear:(a,b,body)=>active().clear(a,b,body),
    prepareStep:(a,b,body,h)=>active().prepareStep?.(a,b,body,h),
  };
  if(residenceLocalEvidence)residenceEntryReceipts=[];
  const pose=plan.kind==="door"?beginDoorInspection(plan,frame,world,
    residenceLocalEvidence?r=>residenceEntryReceipts?.push(r):undefined):
    inspectionEntry(view.yaw,world,(x,z)=>plan.outside(frame.renderToSource(x/CANONICAL_METRES_PER_SOURCE_UNIT,z/CANONICAL_METRES_PER_SOURCE_UNIT)));
  if(!pose){
    showInspectionHint("No safe footing here. Zoom out to choose another spot.");
    return "unavailable";
  }
  entered = true;
  if(touch||startup){
    startupInspectionPending=false;vrPreparationRequested=false;
    inspectionArmed=false;
    inspection={touch,frame,native,world,pose,motionSeconds:0,movementSeconds:0};
    if(touch)touchInspectionFov=camera.camera!.fov;
    else desktopInspectionFov=camera.camera!.fov;
    residentPickGeneration++;pressed.clear();inspectionInput.clear();
    document.body.classList.add("inspection-mode");
    if(touch)document.body.classList.add("inspection-touch-mode");
    touchInspectionHud?.show(touch&&!tvEnabled&&gameplayCanUse());showInspectionHint(touch?"":inspectionCaptureHint);
    tvControls?.sync();
    updateCamera();return;
  }
  if(!inspectionLock)return;
  inspectionPending={frame,native,world,pose,motionSeconds:0,movementSeconds:0};
  pressed.clear();
  canvas.focus({preventScroll:true});
  showInspectionHint("Entering first-person inspection…");
  if(!inspectionLock.attempt()){inspectionPending=undefined;showInspectionHint("Click the map to enter first-person inspection.");}
}
function endTouchInspection(keepPosition:boolean){
  const previous=inspection?.touch?inspection:undefined;
  touchInspectionHud?.show(false);tvRemote.clear();
  if(!previous)return;
  inspection=undefined;inspectionPlanAnchor=undefined;
  if(touchInspectionFov!==undefined){camera.camera!.fov=touchInspectionFov;touchInspectionFov=undefined;}
  document.body.classList.remove("inspection-mode","inspection-touch-mode");
  pressed.clear();showInspectionHint("");navigationFingerprint="";
  if(keepPosition){
    const p=inspectionViewPoint(previous.frame,previous.pose);
    navigate(p.x,p.z,MIN_HALF_HEIGHT);
  }else updateCamera();
}
function finishDesktopInspection(destination: "previous-map" | "inspect-location") {
  const previous=inspection;
  inspection=undefined;inspectionPending=undefined;inspectionPlanAnchor=undefined;
  if(desktopInspectionFov!==undefined){camera.camera!.fov=desktopInspectionFov;desktopInspectionFov=undefined;}
  pressed.clear();inspectionInput.clear();clearInspectionEntry();navigationFingerprint="";
  document.body.classList.remove("inspection-mode");
  if(previous&&destination==="inspect-location"){
    const p=inspectionViewPoint(previous.frame,previous.pose);
    navigate(p.x,p.z,MIN_HALF_HEIGHT);
  }else updateCamera();
}
function leaveDesktopInspection(destination: "previous-map" | "inspect-location") {
  const previous=inspection;
  inspectionLock?.leave(destination);
  // An initial perspective view can exist before the first pointer grant.
  if(previous&&inspection===previous)finishDesktopInspection(destination);
}
function prepareInspectionFrame(dt:number){
  if(!inspectionDetail)return;
  if(inspectionFocusKeys.length){
    // A GPU cache hit does not replay its worker packet. Refill an evicted
    // collision entry from that exact still-rendered upload, not from guesses
    // or extra worker work. At most one rehydrate and one prepare per frame.
    for(const key of inspectionFocusKeys){
      const row=tileCache.get(key);
      if(row?.entity.enabled&&row.inspectionSource&&!inspectionDetail.has(key,row.serial)){
        inspectionDetail.retainCaptured(key,row.serial,row.inspectionSource,inspectionProtectedTiles);
        break;
      }
    }
    inspectionDetail.prepareOne(inspectionFocusKeys);
  }
  if(!inspection&&performance.now()>=inspectionEntryRetryAt&&
      (startupInspectionPending&&inspectionInputSupported&&!document.hidden||vrPreparationRequested&&!document.hidden||touchInspectionPermitted())){
    inspectionEntryRetryAt=performance.now()+250;
    const result=offerInspection(vrPreparationRequested?false:phoneInspectionSupported||tvEnabled,startupInspectionPending||vrPreparationRequested);
    if(result==="unavailable"){startupInspectionPending=false;touchInspectionRequested=false;vrPreparationRequested=false;}
  }
  if(vrInspection?.busy){
    if(!gameplayCanUse()){vrInspection.stop("World not available.");return;}
    if(!inspection){vrInspection.stop("Native view lost.");return;}
    if(!vrInspection.active)return;
    const seconds=inspectionStepDuration(dt),motion=vrInspection.motion(inspection.pose,seconds);
    if(!motion)return;
    inspection.pose=motion.pose;
    if(motion.interact)offerResidenceDoor();
    else if(motion.push&&currentVrPropPilot()){
      const view=inspection,pose=view.pose,active=activePropsPilot,open=residenceOpenDraw,actor=getProtagonistCode(),campaign=campaignIdentity;
      const valid=()=>motion.push!()&&currentVrPropPilot()===active&&residenceOpenDraw===open&&inspection===view&&
        getProtagonistCode()===actor&&campaignIdentity===campaign&&
        Math.hypot(view.pose.feet.x-pose.feet.x,view.pose.feet.y-pose.feet.y,view.pose.feet.z-pose.feet.z)<=.03&&
        Math.abs(Math.atan2(Math.sin(view.pose.yaw-pose.yaw),Math.cos(view.pose.yaw-pose.yaw)))<=.05;
      if(valid())interactNearbyPilotProp("push",valid);
    }
    if(seconds>0){
      updateResidenceRoomHinges(inspection,seconds,motion.keys);
      inspection.pose=stepInspection(inspection.pose,motion.keys,seconds,inspection.world);
      inspection.motionSeconds+=seconds;
      if(motion.keys.forward||motion.keys.back||motion.keys.left||motion.keys.right)inspection.movementSeconds+=seconds;
    }
    if(inspectionStreamRefresh(inspectionPlanAnchor,inspection.pose))selectionDirty=true;
    // Existing physical authority and current room animation, no teleport.
    activePropsPilot?.pilot.advance(dt);
    return;
  }
  if(!inspection||!gameplayCanUse())return;
  activePropsPilot?.pilot.advance(dt);
  if(inspection.touch&&touchInspectionBlocked()){touchInspectionHud?.clear();tvRemote.clear();return;}
  if(inspection.touch||(document.activeElement===canvas&&document.pointerLockElement===canvas)){
    const input=tvEnabled?tvRemote:inspection.touch?touchInspectionInput:inspectionInput;
    const seconds=inspectionStepDuration(dt);
    if(tvEnabled&&seconds>0){const look=tvRemote.look();if(look.x||look.y)inspection.pose=lookTouchInspection(inspection.pose,look.x*seconds*320,look.y*seconds*220);}
    const p=inspection.pose;
    if(seconds>0&&(input.active||!p.grounded||p.crouched)){
      const keys=input.sample();
      updateResidenceRoomHinges(inspection,seconds,keys);
      inspection.pose=stepInspection(p,keys,seconds,inspection.world);
      inspection.motionSeconds+=seconds;
      if(keys.forward!==keys.back||keys.left!==keys.right)inspection.movementSeconds+=seconds;
    }else if(seconds>0)updateResidenceRoomHinges(inspection,seconds);
    if(inspectionStreamRefresh(inspectionPlanAnchor,inspection.pose))selectionDirty=true;
  }
}

const { residentFocus: residentFocusPreview, animalFocus: animalFocusPreview } =
  movementReleaseSettings(globalThis.location?.search);
// Keep the same validated, exclusive campaign checkpoint path used by the public preview.
const residentFocusSavePreview = residentFocusPreview;
const movementFocusBuffer = { entryBufferM: 18, exitBufferM: 24 };
let focusLastCandidateSecond = -1, focusLastCandidateSnapshot = "";

const clock = new FantasyClock();
const actorSources = new Map<pc.Entity, { x: number; z: number }>();
/** Resident drawn by each actor, for click picking. */
const actorResidents = new Map<pc.Entity, Resident>();
// An explicit gate-watch camera visit may show only physically verified
// Simulation residents while the cold full population worker is still busy.
let focusedWatchCodes: string[] = [];
let lastDutyGuardRevision = "";
/** Walking actors: positions at this and the next simulation second, animated per frame. */
const actorMotion = new Map<pc.Entity, { points: { x: number; z: number }[]; lengths: number[]; total: number; startTick: number }>();
/** Set once the renderer exists: the resident whose sprite is under a screen point, if any. */
let pickResidentAt: ((clientX: number, clientY: number) => Resident | undefined) | undefined;
let pickResidentByKeyboard: (() => { resident: Resident; clientX: number; clientY: number } | undefined) | undefined;
let verifyResidentAtTap: ((resident: Resident, x: number, y: number, strictBodyPixel?:boolean) => Promise<boolean>) | undefined;
let residentPickGeneration = 0;
let residentTalkAction:HTMLButtonElement|undefined,offerDirectResidentTalk:(()=>boolean)|undefined,syncDirectResidentPrompt:(()=>void)|undefined,closeDirectResidentTalk:(()=>void)|undefined;
let navigationFingerprint = "";
let rulerState = {
  pixels: 0,
  distanceM: 0,
  start: { lon: 0, lat: 0 },
  end: { lon: 0, lat: 0 },
};
let labelState: {
  id: string;
  anchor: { x: number; y: number };
  rect: Rect;
  leader: boolean;
}[] = [];

function applyTileRenderTransform(tile: Tile, entity: pc.Entity) {
  const transform = renderFrame.patchTransform(tile);
  entity.setLocalPosition(transform.x, 0, transform.z);
  entity.setLocalEulerAngles(0, transform.yawDegrees, 0);
}

function positionActor(actor: pc.Entity, x: number, z: number) {
  const point = renderFrame.sourceToRender(x, z, finalSurfaceAt(x, z).surfaceHeight);
  actor.setLocalPosition(point.x, point.y, point.z);
}

/** The drawn street pool must never describe a moment Simulation has left.
 *
 * The pool is built from a worker snapshot, and a snapshot can be seconds old -
 * tens of seconds while a straddling query runs - or older still after a clock
 * jump. Trusting it meant a person who had walked home, gone indoors or fallen
 * asleep kept standing in the street at their previous spot: measured on this
 * build, 5 of 7 drawn actors were indoors and up to 33 source units from their
 * authoritative feet, including two off-duty guards frozen on the gate post.
 *
 * Re-validating the small drawn set against authoritative Simulation every frame
 * fixes that as a class, whatever made the snapshot stale. Cheap by construction:
 * these identities were already evaluated to be drawn, so their projections are
 * the warm case (measured: milliseconds for the whole visible set).
 *
 * Only presentation is corrected. Nothing here invents, moves or re-schedules a
 * resident; Simulation remains the sole authority for who is where and indoors. */
let lastReconciledTick = -1;
let lastReconciledRevision = -1;
/** Bumped whenever the drawn pool is rebuilt from a snapshot, so reconciliation
 * re-runs even while the evidence clock is pinned and the tick cannot change. */
let drawnPoolRevision = 0;
function reconcileDrawnActors(pool: readonly pc.Entity[], characterVisuals: Awaited<ReturnType<typeof loadDefaultCharacter>>) {
  // Re-validate when Fantasy Time advances OR when the pool was rebuilt. A frozen
  // evidence clock keeps the tick constant, so a tick-only gate would miss every
  // later rebuild and let a stale snapshot place somebody wrongly again (measured:
  // an 11-source-unit drift survived a pinned clock). The revision covers that.
  if (simulation.tick === lastReconciledTick && drawnPoolRevision === lastReconciledRevision) return;
  lastReconciledTick = simulation.tick;
  lastReconciledRevision = drawnPoolRevision;
  for (const actor of pool) {
    if (!actor.enabled) continue;
    const drawn = actorResidents.get(actor);
    if (!drawn) continue;
    const current = simulation.projectedResidentByCode(drawn.code);
    // Not grounded or now indoors (asleep, at dinner, inside a shop): no street
    // actor exists for this person at this Fantasy Time.
    if (!current || !current.grounded || current.indoors) {
      actor.enabled = false;
      actorResidents.delete(actor);
      actorMotion.delete(actor);
      actorSources.delete(actor);
      continue;
    }
    // Keep the remembered fact current so the card, picker, label and evidence
    // all describe the same Fantasy Time as the sprite standing on screen.
    actorResidents.set(actor, current);
    if (residentFocusPreview && simulation.carriesResidentFocusWalk(current.code)) {
      actorMotion.delete(actor);
      const prior = actorSources.get(actor) ?? { x: current.x, z: current.z };
      const destination = { x: current.x, z: current.z };
      if (prior.x !== destination.x || prior.z !== destination.z) {
        const direction = residentWalkingHeadingDelta(prior, destination);
        if (current.activity === "commute") characterVisuals.move(actor, .55, direction.east, direction.south);
      } else if (current.activity !== "commute") characterVisuals.move(actor, 0, 0, 1);
      actorSources.set(actor, destination);
      positionActor(actor, destination.x, destination.z);
    } else if (current.activity !== "commute") {
      // A finished walk must not keep gliding along an old window.
      actorMotion.delete(actor);
      actorSources.set(actor, { x: current.x, z: current.z });
      positionActor(actor, current.x, current.z);
    }
  }
}

function refreshRenderFrameTransforms() {
  for (const { tile, entity } of tileCache.values())
    applyTileRenderTransform(tile, entity);
  for (const [actor, source] of actorSources)
    if (actor.enabled) positionActor(actor, source.x, source.z);
  navigationFingerprint = "";
}

function rebaseRenderFrame(force = false) {
  const changed = force
    ? renderFrame.rebase(view.x, view.z)
    : renderFrame.maybeRebase(view.x, view.z);
  if (changed) refreshRenderFrameTransforms();
  return changed;
}

/** The exposed canonical ground, deck or water is shared by camera and overlay anchors. */
function localVisibleSurfaceHeight(x: number, z: number): number {
  return Math.max(0, visibleSurfaceElevation(finalSurfaceAt(x, z)));
}

function flatWorldPoint(x: number, z: number, y: number): pc.Vec3 {
  const point = renderFrame.sourceToRender(x, z, y);
  if (projectionTransition <= 0.001)
    return new pc.Vec3(point.x, point.y, point.z);
  const focus = renderFrame.sourceToRender(view.x, view.z),
    focusY = elevationToRenderY(localVisibleSurfaceHeight(view.x, view.z));
  return new pc.Vec3(
    point.x - focus.x,
    PLANET_RADIUS + point.y - focusY,
    point.z - focus.z,
  );
}

/** S005 road inspector uses the same camera and final-surface elevation as world meshes. */
function projectTransportGround(x: number, z: number) {
  const surface = finalSurfaceAt(x, z),
    point = renderFrame.sourceToRender(x, z, Math.max(0, surface.surfaceHeight) + 0.5);
  transportGroundPoint.set(point.x, point.y, point.z);
  const screen = camera.camera!.worldToScreen(transportGroundPoint);
  return { x: screen.x, y: screen.y };
}

function surfaceAtScreen(x: number, y: number): LonLat | undefined {
  const lens = camera.camera!;
  app.graphicsDevice.updateClientRect();
  lens.aspectRatio = view.aspect;
  lens.onAppPrerender();
  const origin = lens.screenToWorld(x, y, 0),
    direction = lens.screenToWorld(x, y, lens.farClip).sub(origin).normalize();
  if (projectionTransition > 0.5 && globe) {
    const b = origin.dot(direction),
      d = b * b - origin.lengthSq() + PLANET_RADIUS * PLANET_RADIUS;
    if (d < 0) return undefined;
    const distance = -b - Math.sqrt(d);
    if (distance < 0) return undefined;
    return globe.coordinatesOf(origin.add(direction.mulScalar(distance)));
  }
  const yPlane =
    projectionTransition > 0.001
      ? PLANET_RADIUS
      : elevationToRenderY(localVisibleSurfaceHeight(view.x, view.z));
  const planeDistance = (yPlane - origin.y) / direction.y;
  if (!Number.isFinite(planeDistance) || planeDistance < 0) return undefined;
  // The flat-plane pointer drifts away from the visibly graded street/riverbank
  // when the player explicitly tilts the 3D camera. Refine on the same legal
  // composed final surface; steep/unwalkable cliffs keep the safe plane pick.
  const distance = bridgeInspectionAngle && projectionTransition <= 0.001
    ? tiltedGroundPickDistance(planeDistance, lens.farClip, direction.y,
        t => origin.y + t * direction.y,
        t => {
          const source = renderFrame.renderToSource(
            origin.x + t * direction.x, origin.z + t * direction.z);
          const surface = finalSurfaceAt(source.x, source.z);
          return surface.walkable
            ? elevationToRenderY(Math.max(0, visibleSurfaceElevation(surface)))
            : NaN;
        })
    : planeDistance;
  const point = origin.add(direction.mulScalar(distance)),
    focus = renderFrame.sourceToRender(view.x, view.z),
    localX = point.x + (projectionTransition > 0.001 ? focus.x : 0),
    localZ = point.z + (projectionTransition > 0.001 ? focus.z : 0);
  try {
    return renderFrame.renderToLonLat(localX, localZ);
  } catch {
    return undefined;
  }
}

function panScreen(ax: number, ay: number, bx: number, by: number) {
  const previous = surfaceAtScreen(ax, ay),
    current = surfaceAtScreen(bx, by);
  if (previous && current) {
    const focus = flatToLonLat(view.x, view.z);
    const parallel =
      Math.abs(by - ay) < 0.001 && Math.abs(Math.sin(view.yaw)) < 1e-9;
    const next = parallel
      ? parallelDragFocus(focus, previous, current)
      : draggedFocus(focus, previous, current);
    const flat = lonLatToFlat(next.lon, next.lat);
    const latitude = focus.lat + previous.lat - current.lat;
    if (!parallel && Math.abs(latitude) > Math.PI / 2) {
      notePoleLimit(latitude > 0 ? "north" : "south");
      flat.z = latitude > 0 ? -POLE_DISTANCE : POLE_DISTANCE;
    }
    navigate(flat.x, flat.z);
  }
}

function updateNavigationHud() {
  if(inspection)return; // The FPS view has no top-down map scale or focus ruler.
  const fingerprint = [
    view.x,
    view.z,
    view.yaw,
    view.halfHeight,
    projectionTransition,
    renderFrame.stats.rebases,
    innerWidth,
    innerHeight,
    camera.camera!.aspectRatio,
    app.graphicsDevice.clientRect.width,
    app.graphicsDevice.clientRect.height,
  ].join("/");
  if (fingerprint === navigationFingerprint) return;
  navigationFingerprint = fingerprint;
  const focus = flatToLonLat(view.x, view.z);
  $("focus-coordinates").textContent = coordinateLabel(
    focus,
    projectionTransition <= 0.5,
  );
  $("compass-needle").style.transform =
    `rotate(${(view.yaw * 180) / Math.PI}deg)`;
  // North's screen direction comes from the shared camera attitude. Inferring
  // it from geographic pick deltas introduces projection-dependent zoom drift.
  const screenHeading = -view.yaw || 0;
  $("compass").title =
    `Heading ${(((((screenHeading * 180) / Math.PI) % 360) + 360) % 360).toFixed(0)}° · reset north`;
  $<HTMLSelectElement>("map-scale").value = String(scaleValueForHalfHeight(view.halfHeight));
  const anchor = (CANONICAL_PLANET_DIAMETER * scaleValueForHalfHeight(view.halfHeight)) / 10000;
  const approximate =
    Math.abs(canonicalFootprintForHalfHeight(view.halfHeight) / anchor - 1) >
    0.001;
  $("scale-caption").textContent = approximate ? "Scale ≈" : "Scale";
  let pixels = innerWidth < 700 ? 64 : 104;
  let start: LonLat | undefined, end: LonLat | undefined;
  while (pixels >= 16) {
    start = surfaceAtScreen(innerWidth / 2 - pixels / 2, innerHeight / 2);
    end = surfaceAtScreen(innerWidth / 2 + pixels / 2, innerHeight / 2);
    if (start && end) break;
    pixels -= 8;
  }
  if (start && end) {
    const distanceM = surfaceDistance(start, end);
    rulerState = { pixels, distanceM, start, end };
    $("scale-line").style.width = `${pixels}px`;
    $("scale-text").textContent = distanceLabel(distanceM);
    $("scale-text").title = "Surface distance at map focus";
  }
}

function fail(message: string) {
  errorText = message;
  syncGameplayGate();
  // bootstrap.ts listens until the world is ready: a seed that cannot form a world is recovered there.
  try { window.dispatchEvent(new CustomEvent(WORLD_FAILURE_EVENT, { detail: message })); } catch { /* reporting only */ }
  $("loading").hidden = true;
  $("error").hidden = false;
  $("error").textContent = message;
}
/** Fit the projected sphere, whose centre sits half a radius below the surface focus. */
function freeRadius(): number {
  const cx = innerWidth / 2,
    cy = innerHeight / 2;
  const obstacles: DOMRect[] = [];
  for (const selector of [
    ".masthead",
    ".region-panel",
    ".map-controls",
    ".bottom-bar",
    "#focus-coordinates",
  ]) {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (!box || !box.width) continue;
    obstacles.push(box);
  }
  let low = 0,
    high = Math.min(cx - 8, (innerHeight - cy - 8) / 1.5);
  for (let i = 0; i < 24; i++) {
    const radius = (low + high) / 2,
      centreY = cy + radius * 0.5;
    const clear = obstacles.every(
      (box) =>
        Math.hypot(
          Math.max(box.left - cx, 0, cx - box.right),
          Math.max(box.top - centreY, 0, centreY - box.bottom),
        ) >=
        radius + 8,
    );
    if (clear) low = radius;
    else high = radius;
  }
  return Math.max(60, low);
}
/** Start preparing the globe surface off the main thread; each pass runs once. */
function prepareGlobe() {
  if (globeWorker || globePass >= GLOBE_PASSES.length || !globe) return;
  globeWorker = new Worker(new URL("./globe-worker-bootstrap.ts", import.meta.url), {
    type: "module",
    name: workerNameForActiveCampaign(),
  });
  const request = () => {
    const { width, samples } = GLOBE_PASSES[globePass];
    globeWorker!.postMessage({
      id: globePass,
      width,
      height: width / 2,
      samples,
      relief: GLOBE_RELIEF,
    });
  };
  globeWorker.onmessage = (event) => {
    if (event.data.error) {
      fail(`Globe surface failed: ${event.data.error}`);
      return;
    }
    workerSeeds.set("globe", event.data.seed);
    if (event.data.seed !== WORLD_SEED) {
      fail(`Globe worker built seed ${event.data.seed}, but this page uses ${WORLD_SEED}`);
      return;
    }
    globe!.setSurface(event.data);
    terrainMaterial!.emissiveMap = globe!.surface;
    terrainMaterial!.update();
    forestTerrainMaterial!.emissiveMap = globe!.surface;
    forestTerrainMaterial!.update();
    midForestTerrainMaterial!.emissiveMap = globe!.surface;
    midForestTerrainMaterial!.update();
    coarseTerrainMaterial!.emissiveMap = globe!.surface;
    coarseTerrainMaterial!.update();
    globePass++;
    if (globePass < GLOBE_PASSES.length) request();
    else {
      globeWorker!.terminate();
      globeWorker = undefined;
    }
  };
  globeWorker.onerror = (event) =>
    fail(`Globe worker could not start: ${event.message}`);
  request();
}
function flatCoverageReady() {
  return (
    !selectionDirty &&
    wanted.length > 0 &&
    (wanted.every((tile) => tileCache.has(tile.key)) || coverageComplete)
  );
}
function globeCoverageReady() {
  return globePass >= GLOBE_PASSES.length;
}
function destinationCoverageReady(flatReady = flatCoverageReady()): boolean {
  const globeReady = globeCoverageReady();
  if (desiredProjectionTransition > projectionTransition + 0.001)
    return globeReady;
  if (desiredProjectionTransition < projectionTransition - 0.001)
    return flatReady;
  if (desiredProjectionTransition >= 0.999) return globeReady;
  if (desiredProjectionTransition <= 0.001) return flatReady;
  return globeReady && flatReady;
}
function applyPresentation() {
  if (!globe) return;
  desiredProjectionTransition = projectionTransitionForHalfHeight(
    view.halfHeight,
  );
  const active = projectionTransition > 0.001,
    fullGlobe = projectionTransition >= 0.999,
    // The actual rendered ground/bridge/settlement pad owns camera elevation;
    // raw noise height can clip the entire authoritative 3D close-up.
    targetY = elevationToRenderY(localVisibleSurfaceHeight(view.x, view.z)),
    focusRender = renderFrame.sourceToRender(view.x, view.z);
  globeShown = fullGlobe;
  const lens=camera.camera!;
  if(!inspection&&lens.projection!==pc.PROJECTION_ORTHOGRAPHIC)lens.projection=pc.PROJECTION_ORTHOGRAPHIC;
  document.body.classList.toggle("globe-mode", fullGlobe);
  document.body.classList.toggle("handoff-mode", active && !fullGlobe);
  if (active) {
    flatRoot.setLocalPosition(
      -focusRender.x,
      PLANET_RADIUS - targetY,
      -focusRender.z,
    );
    flatRoot.enabled = !fullGlobe;
    const { lon, lat } = flatToLonLat(view.x, view.z);
    globe.orient(lon, lat, 0);
    globe.setVisible(true);
    globe.setBlend(projectionTransition);
    globe.placeCamera(camera, view.halfHeight, view.yaw);
    camera.camera!.nearClip = 0.1;
    $("cell-panel").hidden = true;
  } else {
    flatRoot.setLocalPosition(0, 0, 0);
    flatRoot.enabled = true;
    globe.setVisible(false);
    globe.setBlend(0);
    if(inspection){
      // The orthographic planet approximation can be above an admitted FPS
      // eye and has no depth test. Retire it before the perspective lens is
      // enabled, even if an entry/resize occurs before the next streaming pass.
      // Local terrain coverage and all fine/medium mesh owners are unchanged.
      const emergencyRoot=tileCache.get(tileAt(0,0,0).key);
      if(emergencyRoot)emergencyRoot.entity.enabled=false;
      const line=inspectionViewLine(inspection.frame,inspection.pose);
      const eye=renderFrame.sourceToRender(line.eye.x,line.eye.z,line.eyeM),
        look=renderFrame.sourceToRender(line.look.x,line.look.z,line.lookM);
      if(vrInspection?.busy){
        if(vrInspection.active)vrInspection.place(inspection.pose,inspection.world);
      }else{
        camera.setPosition(eye.x,eye.y,eye.z);
        camera.lookAt(look.x,look.y,look.z);
        lens.projection=pc.PROJECTION_PERSPECTIVE;
        const verticalFov=inspectionVerticalFov(inspection.touch,view.aspect);
        lens.fov=grassPreview?Math.min(verticalFov,2*Math.atan(Math.tan(89.9*Math.PI/360)/view.aspect)*180/Math.PI):verticalFov;
        lens.nearClip=elevationToRenderY(INSPECTION_LENS.nearM);
        lens.farClip=elevationToRenderY(graphicsPreferences.distanceM);
      }
      if(sunLight)sunLight.shadowDistance=elevationToRenderY(INSPECTION_LENS.farM);
    }else{
      const distance = view.halfHeight * 2.2 + 200;
      // Zoom changes the orthographic footprint, never the local view pitch.
      // Only an explicit bridge-inspection action may use a distinct fixed angle.
      const elevationAngle = bridgeInspectionAngle ? Math.PI / 6 : cameraElevationForHalfHeight(view.halfHeight);
      const horizontal = distance * Math.cos(elevationAngle);
      camera.setPosition(
        focusRender.x + Math.sin(view.yaw) * horizontal,
        targetY + distance * Math.sin(elevationAngle),
        focusRender.z + Math.cos(view.yaw) * horizontal,
      );
      camera.lookAt(focusRender.x, targetY, focusRender.z);
      camera.camera!.orthoHeight = view.halfHeight;
      // Orthographic depth precision depends on the whole clip range. Keeping the
      // realm-sized range at Street scale quantizes distinct seabed/water surfaces
      // into the same depth on WebGL2. Bound it to the visible local footprint plus
      // camera distance and generous terrain/model clearance; globe owns its lens.
      camera.camera!.farClip = Math.max(512, distance +
        2 * view.halfHeight * Math.hypot(1, camera.camera!.aspectRatio) + 128);
      // The ~200-unit orthographic camera can look across steep settlement pads,
      // roofs and river decks. A near plane just 4–19 units before its focus
      // can clip every world mesh even while real tiles are ready and clickable.
      // Orthographic depth precision is linear; use a full foreground range.
      const below = 2 + view.halfHeight * 4;
      camera.camera!.nearClip = 0.1;
      if (sunLight) sunLight.shadowDistance = Math.min(420, distance + below);
    }
  }
  for (const material of [worldMaterial, foliageCardMaterial, terrainMaterial, forestTerrainMaterial, midForestTerrainMaterial, coarseTerrainMaterial, nightGlowMaterial, lampPoolMaterial]) if (material) {
    // Replace terrain pixels rather than stacking translucent skirts over the
    // globe. One retained surface owns each pixel throughout the handoff.
    material.setParameter("flatCoverage", material === terrainMaterial || material === forestTerrainMaterial || material === midForestTerrainMaterial || material === coarseTerrainMaterial ? 1 : 1 - projectionTransition);
  }
  globe.updateStars(camera,fullGlobe);
  const backdrop = globe.backdropColor,
    t = projectionTransition;
  const surfaceOrigin = renderFrame.canonicalOrigin;
  const surfaceFocus = flatToLonLat(view.x, view.z);
  for (const material of [terrainMaterial, forestTerrainMaterial, midForestTerrainMaterial, coarseTerrainMaterial]) {
    material?.setParameter("surfaceOrigin", [surfaceOrigin.lon, surfaceOrigin.lat]);
    material?.setParameter("surfaceOffset", [flatRoot.getLocalPosition().x, flatRoot.getLocalPosition().y, flatRoot.getLocalPosition().z]);
    material?.setParameter("surfaceProjectionWeight", 1 - localDetailWeight(view.halfHeight));
    material?.setParameter("surfaceFocus", [surfaceFocus.lon, surfaceFocus.lat]);
    material?.setParameter("surfaceTransition", projectionTransition);
  }
  camera.camera!.clearColor.set(
    flatBackdrop.r + (backdrop.r - flatBackdrop.r) * t,
    flatBackdrop.g + (backdrop.g - flatBackdrop.g) * t,
    flatBackdrop.b + (backdrop.b - flatBackdrop.b) * t,
    1,
  );
}
function updateCamera() {
  const roadRepresentation=roadRepresentationAtScale(scaleValueForHalfHeight(view.halfHeight)),showRoads=roadRepresentation==='ground';
  document.body.dataset.roadRepresentation=roadRepresentation;
  terrainMaterial?.setParameter("surfaceRoadVisibility",showRoads?1:0);
  forestTerrainMaterial?.setParameter("surfaceRoadVisibility",showRoads?1:0);
  midForestTerrainMaterial?.setParameter("surfaceRoadVisibility",showRoads?1:0);
  coarseTerrainMaterial?.setParameter("surfaceRoadVisibility",showRoads?1:0);
  const showDetails = scaleValueForHalfHeight(view.halfHeight) < SETTLEMENT_ICON_FROM_SCALE;
  document.body.classList.toggle("settlement-overview", !showDetails);
  const showSmallDetails = settlementSmallDetailsVisible(scaleValueForHalfHeight(view.halfHeight));
  const showLighting = closeLightingEnabled(scaleValueForHalfHeight(view.halfHeight));
  const showForestBodies = forestBodiesVisibleAtScale(scaleValueForHalfHeight(view.halfHeight));
  const inspecting=Boolean(inspection);
  if (inspecting !== foliageInspectionSelected || showDetails !== settlementDetailVisible || showLighting !== closeLightingVisible || showSmallDetails !== smallDetailsVisible || showForestBodies !== forestBodiesVisible) {
    foliageInspectionSelected=inspecting;
    settlementDetailVisible = showDetails;
    smallDetailsVisible = showSmallDetails;
    closeLightingVisible = showLighting;
    forestBodiesVisible = showForestBodies;
    setLayers();
  }
  selectionDirty = true;
  desiredProjectionTransition = projectionTransitionForHalfHeight(
    view.halfHeight,
  );
  if (desiredProjectionTransition > 0) prepareGlobe();
  applyPresentation();
}
function updateHandoff(dt: number) {
  const desiredDetail = globeCoverageReady() ? localDetailWeight(view.halfHeight) : 1;
  surfaceDetail += (desiredDetail - surfaceDetail) * (1 - Math.exp(-Math.max(0, dt) / 0.16));
  if (Math.abs(surfaceDetail - desiredDetail) < 0.001) surfaceDetail = desiredDetail;
  terrainMaterial?.setParameter("surfaceDetailWeight", surfaceDetail);
  forestTerrainMaterial?.setParameter("surfaceDetailWeight", surfaceDetail);
  midForestTerrainMaterial?.setParameter("surfaceDetailWeight", surfaceDetail);
  coarseTerrainMaterial?.setParameter("surfaceDetailWeight", surfaceDetail);
  desiredProjectionTransition = projectionTransitionForHalfHeight(
    view.halfHeight,
  );
  if (desiredProjectionTransition > 0) prepareGlobe();
  const now = performance.now(),
    flatReady = flatCoverageReady(),
    destinationReady = destinationCoverageReady(flatReady),
    needsTransition =
      Math.abs(desiredProjectionTransition - projectionTransition) > 0.001;

  if (needsTransition && !handoffActive) {
    handoffActive = true;
    handoffRequestedAt = now;
    handoffDurationMs = 0;
    handoffPreparationWaitMs = 0;
    handoffBlendDurationMs = 0;
    handoffWaitingForDestination = false;
  }
  if (needsTransition)
    handoffDirection =
      desiredProjectionTransition > projectionTransition
        ? "to-globe"
        : "to-flat";

  if (needsTransition && !destinationReady) {
    if (!handoffWaitingForDestination) {
      handoffWaitingForDestination = true;
      handoffPreparationStarted = now;
    }
  } else if (handoffWaitingForDestination) {
    handoffPreparationWaitMs += now - handoffPreparationStarted;
    handoffPreparationStarted = 0;
    handoffWaitingForDestination = false;
  }

  const target = destinationReady
      ? desiredProjectionTransition
      : projectionTransition,
    canMove = Math.abs(target - projectionTransition) > 0.001;
  if (canMove) handoffBlendDurationMs += Math.max(0, dt * 1000);
  projectionTransition = advanceProjectionTransition(
    projectionTransition,
    target,
    dt,
  );

  if (
    handoffActive &&
    Math.abs(projectionTransition - desiredProjectionTransition) <= 0.001 &&
    destinationCoverageReady(flatReady)
  ) {
    if (handoffWaitingForDestination) {
      handoffPreparationWaitMs += now - handoffPreparationStarted;
      handoffPreparationStarted = 0;
      handoffWaitingForDestination = false;
    }
    handoffDurationMs = now - handoffRequestedAt;
    handoffActive = false;
    handoffDirection = "none";
  }
  applyPresentation();
}
function notePoleLimit(side: "north" | "south") {
  poleLimit = side;
  poleLimitUntil = performance.now() + 1600;
  poleStopCount++;
}
function navigate(x: number, z: number, height = view.halfHeight) {
  if(vrInspection?.busy)return;
  startupInspectionPending=false;touchInspectionRequested=false;vrPreparationRequested=false;
  if(inspection?.touch)endTouchInspection(false);
  else if(inspection||inspectionLock?.phase==="requesting")leaveDesktopInspection("previous-map");
  if(inspectionArmed)clearInspectionEntry();
  view.halfHeight = Math.max(
    MIN_HALF_HEIGHT,
    Math.min(Math.max(GLOBE_FROM, globeFit) * 1.3, height),
  );
  const boundedZ = Math.max(-POLE_DISTANCE, Math.min(POLE_DISTANCE, z));
  if (boundedZ !== z) notePoleLimit(z < -POLE_DISTANCE ? "north" : "south");
  view.x = wrapX(x);
  view.z = boundedZ;
  rebaseRenderFrame();
  // Leaving Province level means the globe may be needed soon.
  if (view.halfHeight >= 230) prepareGlobe();
  updateCamera();
}
function makeGeometryMesh(g:Geometry) {
  if (g.positions.length === 0) return;
  const candidateMesh = new pc.Mesh(app.graphicsDevice);
  candidateMesh.setPositions(g.positions);
  candidateMesh.setNormals(g.normals);
  candidateMesh.setColors32(g.colors);
  if (g.uvs) candidateMesh.setUvs(0, g.uvs);
  if (g.forestCoarseTint) candidateMesh.setVertexStream(pc.SEMANTIC_ATTR8, g.forestCoarseTint, 4, undefined, pc.TYPE_UINT8, true);
  // Tree-canopy breeze weight; only foliage geometry has it, and only the foliage
  // material reads it, so no other mesh or material is affected.
  // Float32 with one component => a 4-byte vertex stride. WebGPU requires the stride
  // to be a multiple of 4; a 1-byte Uint8 stream made it reject the pipeline.
  if (g.leafSway) candidateMesh.setVertexStream(pc.SEMANTIC_ATTR8, g.leafSway, 1, undefined, pc.TYPE_FLOAT32, false);
  if (g.leafSway) {
    foliageUploadStats.foliageMeshes++;
    for (let v = 0; v < g.leafSway.length; v++) if (g.leafSway[v] > 0) foliageUploadStats.swayVertices++;
    for (let v = 0; v < g.leafSway.length; v++) if (g.leafSway[v] > foliageUploadStats.swayPeak) foliageUploadStats.swayPeak = g.leafSway[v];
  }
  if(g.leafyWind) candidateMesh.setVertexStream(pc.SEMANTIC_ATTR9,g.leafyWind,2,undefined,pc.TYPE_FLOAT32,false);
  candidateMesh.setIndices(g.indices);
  candidateMesh.update(pc.PRIMITIVE_TRIANGLES);
  if(g.leafyDensityEnds)fpsLeafyDensityEnds.set(candidateMesh,g.leafyDensityEnds);
  return candidateMesh;
}
function uploadGeometry(
  g: Geometry,
  parent: pc.Entity,
  name: string,
  material: pc.StandardMaterial,
  coverage = false,
): pc.Mesh | undefined {
  if (g.positions.length === 0) return;
  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions(g.positions);
  mesh.setNormals(g.normals);
  mesh.setColors32(g.colors);
  if (g.uvs) mesh.setUvs(0, g.uvs);
  if (g.forestCoarseTint) mesh.setVertexStream(pc.SEMANTIC_ATTR8, g.forestCoarseTint, 4, undefined, pc.TYPE_UINT8, true);
  // Tree-canopy breeze weight; only foliage geometry has it, and only the foliage
  // material reads it, so no other mesh or material is affected.
  // Float32 with one component => a 4-byte vertex stride. WebGPU requires the stride
  // to be a multiple of 4; a 1-byte Uint8 stream made it reject the pipeline.
  if (g.leafSway) mesh.setVertexStream(pc.SEMANTIC_ATTR8, g.leafSway, 1, undefined, pc.TYPE_FLOAT32, false);
  if (g.leafSway) {
    foliageUploadStats.foliageMeshes++;
    for (let v = 0; v < g.leafSway.length; v++) if (g.leafSway[v] > 0) foliageUploadStats.swayVertices++;
    for (let v = 0; v < g.leafSway.length; v++) if (g.leafSway[v] > foliageUploadStats.swayPeak) foliageUploadStats.swayPeak = g.leafSway[v];
  }
  if(g.leafyWind) mesh.setVertexStream(pc.SEMANTIC_ATTR9,g.leafyWind,2,undefined,pc.TYPE_FLOAT32,false);
  mesh.setIndices(g.indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  if(g.leafyDensityEnds)fpsLeafyDensityEnds.set(mesh,g.leafyDensityEnds);
  const bounds=g.leafyWind?mesh.aabb.clone():undefined;
  if(bounds&&g.leafyWind){
    const pad=leafyWindCullPad(g.leafyWind);
    bounds.halfExtents.x+=pad;
    bounds.halfExtents.z+=pad;
  }
  const meshInstance=new pc.MeshInstance(mesh,g.leafyWind&&animatedLeafyCardMaterial?animatedLeafyCardMaterial:material);
  if(bounds)meshInstance.setCustomAabb(bounds);
  const entity = new pc.Entity(name);
  entity.addComponent("render", {
    meshInstances: [meshInstance],
    layers: coverage ? [coverageTerrainLayer.id] : material === coarseTerrainMaterial ? [coarseTerrainLayer.id] : [pc.LAYERID_WORLD],
    // Close-up props (yard objects, Blender models, furniture) cast shadows too: they only exist at
    // Hero/Close zoom, where the shadow range is fitted tightly around the view (updateCamera).
    castShadows: name !== "terrain" && !["nightGlow", "lampPools", "residenceGlass", "fpsDistantHomes", "fpsDistantCanopy"].includes(name),
    receiveShadows: true,
  });
  parent.addChild(entity);
  entity.enabled = tileLayerVisible(name);
  return mesh;
}
function tileLayerVisible(name:string):boolean {
  if (name === "terrain") return true;
  if (name === "fpsDistantHomes")
    return Boolean(inspection) && graphicsPreferences.quality === "high" && layers.structures && settlementDetailVisible;
  if (name === "fpsDistantCanopy")
    return Boolean(inspection) && graphicsPreferences.quality === "high" && layers.nature && forestBodiesVisible;
  if (name === "fpsMidNature") return false; // FPS ownership swaps with map trees and close foliage.
  if (name === "fpsNature") return false; // updateFpsForest owns this layer.
  if (name === "nature") return layers.nature && reliefSceneryVisible(forestBodiesVisible, bridgeInspectionAngle);
  if (name === "streetTrees" || name === "fpsRoadsideTrees")
    return (name === "fpsRoadsideTrees") === Boolean(inspection) && layers.nature && layers.structures &&
      settlementDetailVisible && smallDetailsVisible && reliefSceneryVisible(forestBodiesVisible, bridgeInspectionAngle);
  if (name === "detail") return layers.structures && layers.nature && settlementDetailVisible && smallDetailsVisible;
  // Physical close-up objects remain present regardless of the lighting tier.
  if (name === "residenceGlass") return layers.structures&&settlementDetailVisible;
  if (name === "closeDetail")
    return layers.structures && settlementDetailVisible && smallDetailsVisible;
  if (name === "nightGlow" || name === "lampPools")
    return layers.structures && settlementDetailVisible && smallDetailsVisible && closeLightingVisible && eveningGlow > GLOW_VISIBILITY_EPSILON;
  return layers.structures && settlementDetailVisible && (name === "structures" || layers.nature);
}
function updateFpsForestPromotions(now:number){
  for(const [key,started] of fpsForestPromotions){
    const record=tileCache.get(key);
    const finish=!inspection||!record?.entity.enabled||now-started>=FPS_FOREST_PROMOTION_MS;
    const elapsed=finish?FPS_FOREST_PROMOTION_MS:now-started;
    for(const name of ["fpsNature","fpsMidNature"]){
      const instance=(record?.entity.findByName(name) as pc.Entity|null|undefined)?.render?.meshInstances[0];
      const mesh=instance?.mesh;
      if(!mesh)continue;
      // Mid foliage retains the ordinary density progression. Native close
      // trunks install all at once after this promotion, never grow a new
      // physical wall under the avatar through a delayed index prefix.
      if(name==="fpsNature"&&record?.fpsForest?.contact&&record.fpsForest.mesh===mesh){mesh.primitive[0].count=record.fpsForest.fullIndices;continue;}
      const ends=fpsLeafyDensityEnds.get(mesh);
      if(ends)mesh.primitive[0].count=forestPromotionIndexCount(ends,elapsed);
    }
    if(finish)fpsForestPromotions.delete(key);
  }
}
function fpsTrunkPlacementClear(record:CachedTile,trunks:TrunkContactReceipt,fullIndices:number){
  if(!inspection)return false;
  const {frame,pose}=inspection,transform=frame.patchTransform(record.tile),body=pose.crouched?INSPECTION_CROUCH:INSPECTION_BODY;
  const collision=inspectionCollision({supports:()=>undefined,solids:q=>fpsTrunkSolids(trunks,transform,fullIndices,q)});
  return collision.clear(pose.feet,pose.feet,body)===true;
}
function clearDeferredFpsForest(record:CachedTile){
  const pending=record.fpsForestDeferred;if(!pending)return;
  record.bytes-=pending.trunks.bytes;cachedGeometryBytes-=pending.trunks.bytes;
  record.fpsForestDeferred=undefined;deferredFpsForest.delete(record.tile.key);
}
function syncFpsForestOwner(record:CachedTile) {
  const mid=record.entity.findByName("fpsMidNature"),close=record.fpsForest;
  const visible=tileLayerVisible("nature"),stock=record.entity.findByName("nature");
  if(close){
    const valid=Boolean(inspection)&&visible&&(!close.contact||close.serial===record.serial);
    close.replacement.enabled=valid&&(!close.contact||close.replacement.enabled||fpsTrunkPlacementClear(record,close.contact,close.fullIndices));
  }
  if(mid)mid.enabled=Boolean(inspection)&&visible&&!close?.replacement.enabled;
  if(stock&&(mid||close))stock.enabled=visible&&!mid?.enabled&&!close?.replacement.enabled;
}
function setLayers() {
  for (const record of tileCache.values()) {
    for (const child of record.entity.children as pc.Entity[]) {
      // Occupancy refresh owns this layer, including when it has no geometry.
      if (child.name !== "nightGlowHomes") child.enabled = tileLayerVisible(child.name);
    }
    syncFpsForestOwner(record);
  }
}
/**
 * Background prefetch: once everything on screen is loaded, the idle worker keeps generating
 * what the player is likely to need next, nearest first — two same-detail rings around the
 * view, then the views of the nearest towns and ruins/shrines. It stops at 85% of the cache
 * trim threshold so prefetching never forces anything already cached out.
 */
let prefetchQueue: Tile[] = [], prefetchFingerprint = "", prefetched = 0;
// Idle-only scene warming must yield to playable current-view rendering.
// Measured frame cadence is presentation scheduling, never SEED/Simulation truth.
let measuredStreamingFps = 0;
function prefetchCandidates(): Tile[] {
  const seen = new Set<string>(), out: { tile: Tile; distance: number }[] = [],
    push = (tile: Tile | undefined, weight = 1) => {
      if (!tile || seen.has(tile.key)) return;
      seen.add(tile.key);
      out.push({ tile, distance: Math.hypot(wrapSourceX(tile.minX + tile.size / 2 - view.x), tile.minZ + tile.size / 2 - view.z) * weight });
    };
  const at = (level: number, x: number, z: number) => {
    const count = 2 ** level;
    try { return tileAt(level, ((x % count) + count) % count, z); } catch { return undefined; }
  };
  for (const tile of wanted) for (let ring = 1; ring <= 2; ring++)
    for (let dx = -ring; dx <= ring; dx++) for (let dz = -ring; dz <= ring; dz++)
      if (Math.max(Math.abs(dx), Math.abs(dz)) === ring) push(at(tile.level, tile.x + dx, tile.z + dz));
  // Nearby destinations the player can jump to from the town and site cards.
  const near = (x: number, z: number) => Math.hypot(wrapSourceX(x - view.x), z - view.z);
  const destinations = [
    ...places.filter((place) => near(place.x, place.z) < metresToSource(25_000)).sort((a, b) => near(a.x, a.z) - near(b.x, b.z)).slice(0, 4)
      .map((place) => ({ x: place.x, z: place.z, halfHeight: place.kind === "city" ? 60 : 25 })),
    ...nearbyCriticalSites(view.x, view.z, metresToSource(30_000), 2).map((site) => ({ x: site.x, z: site.z, halfHeight: 25 })),
  ];
  for (const destination of destinations)
    for (const tile of selectTiles({ ...view, cameraSideReach: 0, x: destination.x, z: destination.z, halfHeight: Math.min(view.halfHeight, destination.halfHeight) }, 190, 6)) push(tile, 1.5);
  return out.sort((a, b) => a.distance - b.distance).map((entry) => entry.tile).slice(0, 96);
}
/** Portable, conservative pressure basis used to admit terrain workers. */
function terrainAdmissionEstimate(){
  const surfaceBytes=globe?globe.stats.textureWidth*globe.stats.textureHeight*4:0,
    readyBytes=uploads.reduce((sum,job)=>sum+estimateGeometryBytes(job.data),0),
    cpuBytes=cachedGeometryBytes+readyBytes+surfaceBytes+continuityCpuBytes()+(dogGameFeed?.bytes??0)+wolfRetainedBytes()+inspectionBytes()+billboardWarmBytes(),
    gpuBytes=cachedGeometryBytes+Math.ceil(surfaceBytes*4/3);
  return {cpuBytes,gpuBytes};
}
/**
 * Combined CPU+GPU pressure for the single admission/trim ceiling, computed on
 * the SAME basis as the resource ledger so the two can never disagree about
 * whether the app is inside its approved budget. Device VRAM already contains
 * the terrain GPU buffers and the globe surface, so those narrow estimates are
 * omitted when the device reports; they remain when it does not. See
 * buildLedger() in memory-ledger.ts.
 */
function combinedResourcePressureBytes(): number {
  const ready = uploads.reduce((sum, job) => sum + estimateGeometryBytes(job.data), 0);
  const surface = globe ? globe.stats.textureWidth * globe.stats.textureHeight * 4 : 0;
  const vram = measureDeviceVram();
  const assets = vram ? { textures: 0, meshes: 0 } : measureAssetBytes();
  const cpu = cachedGeometryBytes + ready + continuityCpuBytes() + (dogGameFeed?.bytes??0)+wolfRetainedBytes() + inspectionBytes() + billboardWarmBytes() + (vram ? 0 : surface);
  const gpu = ready + (vram ? vram.total : cachedGeometryBytes + Math.ceil(surface * 4 / 3) + assets.textures + assets.meshes);
  return cpu + gpu;
}
function prefetchNext(root: Tile) {
  void root;
  const fingerprint = `${wanted.map((tile) => tile.key).join(",")}|${Math.round(view.x)}|${Math.round(view.z)}`;
  if (fingerprint !== prefetchFingerprint) { prefetchFingerprint = fingerprint; prefetchQueue = prefetchCandidates(); warmSettlements(); }
  // Leave headroom below the ceiling so optional warming can never trigger a trim.
  if (combinedResourcePressureBytes() > streamingBudget.cacheTrimStartBytes * .85) return;
  while (prefetchQueue.length) {
    const tile = prefetchQueue.shift()!;
    if (tileCache.has(tile.key) || pending.has(tile.key)) continue;
    prefetched++;
    request(tile, "detail");
    return;
  }
}
/** Pre-build settlement plans, lots and street data for nearby towns in idle main-thread time. */
let warmedPlaces = new Set<string>();
function warmSettlements() {
  // Building up to four other town plans synchronously on this UI thread can
  // starve the first real resident canvas click. Keep optional cache warming
  // for wider views, but never compete with a close-up authority query.
  if (residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready).inspect || residentQueries.busy) return;
  const idle = (globalThis as { requestIdleCallback?: (callback: () => void) => number }).requestIdleCallback ?? ((callback: () => void) => setTimeout(callback, 50));
  const near = (x: number, z: number) => Math.hypot(wrapSourceX(x - view.x), z - view.z),
    targets = places.filter((place) => !warmedPlaces.has(place.code) && near(place.x, place.z) < metresToSource(20_000)).sort((a, b) => near(a.x, a.z) - near(b.x, b.z)).slice(0, 4);
  for (const place of targets) idle(() => {
    // A player may zoom into the settlement before the idle callback executes.
    // Deferred prewarming must not lock their newly interactive resident view.
    if (residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready).inspect || residentQueries.busy ||
        warmedPlaces.has(place.code)) return;
    warmedPlaces.add(place.code);
    if (warmedPlaces.size > 32) warmedPlaces = new Set([...warmedPlaces].slice(-16));
    settlementHomeFor(place, 0);
  });
}
function request(tile: Tile, kind: TileJobKind = "detail") {
  const job:TileJob = {tile,kind}, key = tileJobKey(job);
  if (tileCache.has(key) || pending.has(key)) return;
  if(wolfPrepared.size&&wolfPreparedEpoch!==campaignIdentity?.id)clearWolfPrepared();
  const prepared=kind==="detail"?wolfPrepared.get(key):undefined;
  if(prepared){
    // Move native evidence's optional ready copy into the normal uploader;
    // do not rebuild its tile when the viewer later arrives.
    wolfPrepared.delete(key);wolfPreparedBytes-=estimateGeometryBytes(prepared.data);
    pending.add(key);uploads.push(prepared);wolfForegroundReused++;return;
  }
  // Each idle worker takes one job; priorities are recomputed every frame, never queued FIFO.
  if (!idleWorkers.length || generationReadyInUse() >= generationLimit()) return;
  const {cpuBytes,gpuBytes}=terrainAdmissionEstimate();
  if(!streamingMemoryReservationFits(cpuBytes,gpuBytes,NATURAL_WORKER_SCRATCH_RESERVE_BYTES,streamingBudget))return;
  // Annotate only this already-admitted normal detail job; never force detail.
  if(kind==="detail"&&dogGameFeed&&streamingMemoryReservationFits(cpuBytes,gpuBytes,NATURAL_WORKER_SCRATCH_RESERVE_BYTES+256*1024,streamingBudget)){
    const homes=dogGameFeed.homes(tile);
    if(homes.length)job.dogSurveyHomes=homes;
  }
  if (inspectionDetail && kind === "detail" && tile.size === 2)
    job.includeResidenceInteriorSources = true;
  pending.add(key);
  inFlight++;
  maxGenerationReadyObserved = Math.max(maxGenerationReadyObserved, generationReadyInUse());
  if(kind === "detail")detailGenerationJobs++;else coverageGenerationJobs++;
  const workerIndex = terrainWorkerIndexAvoidingWarmResident(
    idleWorkers.map(worker => workers.indexOf(worker)), warmedResidentWorkers);
  idleWorkers.splice(workerIndex, 1)[0].postMessage(job);
}
/** Bounded native evidence only after mandatory terrain/resident admission.
 * Reuse an existing native demand or exact cached CPU geometry first.
 * No selection based on the camera and never regenerate an already cached tile. */
function tryWolfNative():boolean{
  const game=wolfGame;
  if(!game||wolfWork||wolfAuthorityWorker||(!game.authorityPending()&&!game.controller.diagnostic().transport.queued))return false;
  if(combinedResourcePressureBytes()+NATURAL_WORKER_SCRATCH_RESERVE_BYTES+game.copyLimit+WOLF_READY_NATIVE_LIMIT>
    streamingBudget.cacheTrimStartBytes*.85)return false;
  const now=performance.now(),stamp=[view.x,view.z,view.halfHeight,view.yaw,view.elevationAngle,view.pixels,view.aspect].join("/");
  if(stamp!==wolfIdleView){wolfIdleView=stamp;wolfIdleSince=now;return false}
  // Newly moved cameras get first claim even after their urgent queue looks empty.
  if(now-wolfIdleSince<900)return false;
  if(game.authorityPending()){
    const job=game.takeAuthority();
    const index=terrainWorkerIndexAvoidingWarmResident(idleWorkers.map(w=>workers.indexOf(w)),warmedResidentWorkers);
    const worker=idleWorkers.splice(index,1)[0];
    if(!worker||!job)return false;
    wolfAuthorityWorker=worker;inFlight++;
    maxGenerationReadyObserved=Math.max(maxGenerationReadyObserved,generationReadyInUse());
    worker.postMessage(job);
    return true;
  }
  const lease=game.controller.takeNativeLease(now);
  if(!lease)return false;
  const tile=lease.job.tile,key=tile.key, warm=tileCache.get(key),
    buffered=uploads.find(job=>job.kind==="detail"&&job.jobKey===key);
  if(warm){
    game.transport.warmReused++;
    const data=game.readWarm(warm)??undefined;
    game.receive(lease.ticket,{kind:"detail",jobKey:key,tile:warm.tile,data,
      natural:{replaced:warm.nativeAdaptive===true}},now,warm.workerSeed);
    return true;
  }
  if(buffered){
    game.transport.bufferedReused++;
    game.receive(lease.ticket,buffered,now,buffered.workerSeed);
    return true;
  }
  if(pending.has(key)){
    wolfWork={lease,worker:null};
    game.transport.pendingReused++;
    return true;
  }
  const index=terrainWorkerIndexAvoidingWarmResident(idleWorkers.map(w=>workers.indexOf(w)),warmedResidentWorkers);
  const worker=idleWorkers.splice(index,1)[0];
  if(!worker){game.controller.confirmNativeRetire(lease.ticket);return false}
  wolfWork={lease,worker};
  pending.add(key);inFlight++;detailGenerationJobs++;
  maxGenerationReadyObserved=Math.max(maxGenerationReadyObserved,generationReadyInUse());
  game.transport.dispatched++;
  worker.postMessage(lease.job);
  return true;
}
let inspectionStartupDetail: readonly Tile[] | undefined;
function refreshSelection() {
  // Reserve bounded capacity for old and incoming coverage during the 240 ms blend.
  view.cameraSideReach = cameraSideReliefReach(view, (x, z) => localVisibleSurfaceHeight(x, z), localVisibleSurfaceHeight(view.x, view.z));
  const limit=Math.floor(streamingBudget.activePatches/2);
  const localView=inspection?{...view,...inspectionViewPoint(inspection.frame,inspection.pose),cameraSideReach:0}:view;
  wanted=selectTiles(localView,190,limit);
  const coverageView=inspection?
    inspectionTerrainCoverageView(localView,view.aspect,view.pixels,inspection.touch,graphicsPreferences.distanceM) :view;
  coverageTiles=selectTiles(coverageView,Math.max(512,view.pixels*.75),16);
  inspectionStartupDetail=undefined;
  inspectionFocusKeys=[];
  inspectionProtectedTiles.clear();
  if(inspectionDetail&&(inspectionInputSupported||touchInspectionRequested||inspection?.touch||rendererState.immersiveVrSupport&&!!(inspection||vrPreparationRequested))&&inspectionAtLimit()){
    const near=inspectionTile(localView.x,localView.z), ring=near&&inspectionHalo(near);
    if(ring&&ring.length<=limit){
      const preferred=new Map<string,Tile>();
      const plan=(inspectionArmed||touchInspectionRequested)?inspectionEntryProbe?.plan:undefined;
      const open=residenceOpenDraw, owner=open&&tileCache.get(open.key);
      const activeRoomHalo=owner&&owner.serial===open?.serial&&open.frame===inspection?.frame
        ? inspectionHalo(owner.tile):undefined;
      if(activeRoomHalo)for(const tile of activeRoomHalo)preferred.set(tile.key,tile);
      const cave=currentCaveDraw(inspection?.frame);
      const caveOwner=cave?.open?tileCache.get(cave.target.key):undefined;
      if(caveOwner)for(const tile of inspectionHalo(caveOwner.tile)??[])preferred.set(tile.key,tile);
      if(plan?.kind==="door")for(const tile of plan.tiles)preferred.set(tile.key,tile);
      for(const tile of ring)preferred.set(tile.key,tile);
      if(inspection){
        for(const tile of inspectionNearCandidates(inspection.frame,inspection.pose))preferred.set(tile.key,tile);
        const forward=inspectionViewPoint(inspection.frame,inspection.pose,16), t=inspectionTile(forward.x,forward.z);
        for(const tile of (t&&inspectionHalo(t))??[])preferred.set(tile.key,tile);
      }
      // Only index collision candidates, not every fine tile selected for
      // top-down relief. The latter still renders normally on the GPU.
      inspectionFocusKeys=[...preferred.keys()].slice(0,limit);
      for(const key of inspectionFocusKeys)inspectionProtectedTiles.add(key);
      for(const tile of wanted)if(tile.size===2)preferred.set(tile.key,tile);
      const reserve = inspection && graphicsPreferences.distanceM > 150
        ? Math.min(Math.floor(limit / 2), Math.max(0, limit - inspectionFocusKeys.length)) : 0;
      const nearTiles = [...preferred.values()].slice(0,limit - reserve);
      inspectionStartupDetail = reserve ? nearTiles : undefined;
      wanted = reserve ? [...nearTiles,
        ...inspectionSceneryFringe(coverageTiles, nearTiles, limit - nearTiles.length, tileAt, localView, fpsVillageWallPriority(localView,graphicsPreferences.distanceM))] : nearTiles;
    }
  }
  inspectionPlanAnchor=inspection?.pose;
  if (wanted.some(tile => tile.size === 64)) {
    const limit = Math.floor(streamingBudget.activePatches / 2);
    const key = [Math.round(view.x/8),Math.round(view.z/8),view.yaw,view.elevationAngle,view.pixels,view.aspect,limit].join("/");
    if (key !== forestBandKey) {
      forestBandKey = key;
      forestBand = forestDetailZoomBand(view,limit);
    }
  }
  forestTerrainMaterial?.setParameter("forestCoarseWeight", forestCoarseWeight(view.halfHeight, forestBand));
  if (wanted.some(tile => tile.size === 512)) {
    const limit = Math.floor(streamingBudget.activePatches / 2);
    const key = [Math.round(view.x/8),Math.round(view.z/8),view.yaw,view.elevationAngle,view.pixels,view.aspect,limit].join("/");
    if (key !== midForestBandKey) {
      midForestBandKey = key;
      midForestBand = forestDetailZoomBand(view, limit, 512);
    }
  }
  if (wanted.some(tile => tile.size === 256)) {
    const limit=Math.floor(streamingBudget.activePatches/2);
    const key=[Math.round(view.x/8),Math.round(view.z/8),view.yaw,view.elevationAngle,view.pixels,view.aspect,limit].join("/");
    if(key!==lowerFringeBandKey){
      lowerFringeBandKey=key;
      lowerFringeBand=forestDetailZoomBand(view,limit,256);
    }
  }
  const [lowerFringeMin,lowerFringeMax]=lowerFringeBand;
  forestTerrainMaterial?.setParameter("forestParentWeight", lowerFringeMax<=lowerFringeMin?0:
    forestCoarseWeight(view.halfHeight,[lowerFringeMax-(lowerFringeMax-lowerFringeMin)*.25,lowerFringeMax]));
  midForestTerrainMaterial?.setParameter("forestCoarseWeight", forestCoarseWeight(view.halfHeight, midForestBand));
  const [forestBandLow,forestBandHigh]=midForestBand;
  midForestTerrainMaterial?.setParameter("forestParentWeight", forestBandHigh<=forestBandLow?0:
    forestCoarseWeight(view.halfHeight,[forestBandHigh-(forestBandHigh-forestBandLow)*.25,forestBandHigh]));
  coverageComplete = false; coverageStartedAt = performance.now(); coverageDurationMs = 0;
  const nextWantedKeys = new Set(wanted.map((tile) => tile.key));
  for (const tile of wanted)
    if (!previousWantedKeys.has(tile.key)) {
      if (tileCache.has(tile.key)) cacheHits++;
      else cacheMisses++;
    }
  previousWantedKeys.clear();
  for (const key of nextWantedKeys) previousWantedKeys.add(key);
  revision++;
  selectionDirty = false;
  const name =
    view.halfHeight < 70
      ? "Street"
      : view.halfHeight < 230
        ? "Village"
        : view.halfHeight < 900
          ? "Province"
          : view.halfHeight < GLOBE_FROM
            ? "Country"
            : "Realm";
  $("detail-name").textContent = name;
  const dotCount = { Street: 5, Village: 4, Province: 3, Country: 2, Realm: 1 }[
    name
  ];
  document
    .querySelectorAll(".detail-dots i")
    .forEach((dot, i) => dot.classList.toggle("active", i < dotCount));
  const s = nearestPlace(view.x, view.z);
  $("place-name").textContent = globeShown
    ? continentalEnvelope(view.x, view.z) < 1
      ? continentAt(view.x, view.z).name
      : "The open sea"
    : s && Math.hypot(view.x - s.x, view.z - s.z) < 200
      ? s.name
      : "The wild marches";
  updateNavigationHud();
}
/** Swap one batch for one batch. At most the nine existing inspection tiles,
 * one upload per frame; release specialized GPU buffers when leaving the halo. */
function updateFpsForest(material:pc.StandardMaterial) {
  const point=inspection&&tileLayerVisible("nature")?inspectionViewPoint(inspection.frame,inspection.pose):undefined;
  const requested=point&&inspectionTile(point.x,point.z);
  leafyForestHaloCenter=holdLeafyForestHalo(leafyForestHaloCenter,requested,point);
  if (!point && !activeFpsForest.size&&!deferredFpsForest.size) return;
  const near=leafyForestHaloCenter??requested;
  const halo=near?[near,...(inspectionHalo(near)??[]).filter(tile=>tile.key!==near.key)]:[];
  const wanted=new Set(halo.map(tile=>tile.key));
  for (const key of activeFpsForest) {
    const record=tileCache.get(key), close=record?.fpsForest;
    if (record?.entity.enabled && wanted.has(key) && close?.replacement) continue;
    if (record && close?.replacement) {
      close.replacement.destroy();
      record.bytes-=close.replacementBytes;cachedGeometryBytes-=close.replacementBytes;
      record.fpsForest=undefined;
      const standard=record.entity.findByName("nature");
      if (standard) standard.enabled=tileLayerVisible("nature");
    }
    activeFpsForest.delete(key);
  }
  for(const key of deferredFpsForest){const r=tileCache.get(key);
    if(r?.entity.enabled&&wanted.has(key)&&r.fpsForestDeferred?.serial===r.serial)continue;
    if(r)clearDeferredFpsForest(r);deferredFpsForest.delete(key);
  }
  let built=false;
  for (const tile of halo) {
    const record=tileCache.get(tile.key);
    if (!record?.entity.enabled || record.noFpsForest || record.tile.size!==2||record.workerSeed!==WORLD_SEED||record.kind!=="detail") continue;
    const standard=record.entity.findByName("nature");
    if (!standard) {record.noFpsForest=true;continue;}
    const pilot=activeFpsTrunkPilot(WORLD_SEED,tile.key);
    if (!record.fpsForest && !built && !captureStreamingQuiesced && (!pilot||!fpsForestPromotions.has(tile.key))&&
        uploadsThisFrame<streamingBudget.maxUploadsPerFrame) {
      // Keep only a compact receipt while overlap prevents an upload; never
      // regenerate the candidate on each frame or camera turn.
      if(record.fpsForestDeferred){const d=record.fpsForestDeferred;
        if(d.serial===record.serial&&!fpsTrunkPlacementClear(record,d.trunks,d.fullIndices))continue;
        clearDeferredFpsForest(record);
      }
      const {cpuBytes,gpuBytes}=terrainAdmissionEstimate();
      if(!streamingMemoryReservationFits(cpuBytes,gpuBytes,512*1024,streamingBudget)) continue;
      built=true;
      const close=buildFpsForestGeometry(record.tile,undefined,true,"leafy",undefined,true,undefined,pilot??false);
      if(!close){record.noFpsForest=true;continue;}
      const contact=pilot?captureFpsTrunkContact(close.geometry):undefined;if(pilot&&!contact){record.noFpsForest=true;continue;}
      const fullIndices=close.geometry.indices.length,replacementBytes=estimateGeometryBytes({mesh:close.geometry})+(contact?.bytes??0)+(close.geometry.leafyTrunks?.length??0)*192;
      if(contact&&!streamingMemoryReservationFits(cpuBytes,gpuBytes,replacementBytes*2,streamingBudget))continue;
      if(contact&&!fpsTrunkPlacementClear(record,contact,fullIndices)){
        record.fpsForestDeferred={serial:record.serial,trunks:contact,fullIndices};deferredFpsForest.add(tile.key);
        record.bytes+=contact.bytes;cachedGeometryBytes+=contact.bytes;continue;
      }
      const mesh=uploadGeometry(close.geometry,record.entity,"fpsNature",close.geometry.uvs ? foliageCardMaterial! : material);
      const replacement=record.entity.findByName("fpsNature") as pc.Entity|null;
      if (replacement&&mesh) {
        record.fpsForest={treeCount:close.treeCount,replacement,replacementBytes,serial:record.serial,mesh,fullIndices,contact,trunks:close.geometry.leafyTrunks};
        cachedGeometryBytes+=replacementBytes;record.bytes+=replacementBytes;
        uploadsThisFrame++;
        maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
        activeFpsForest.add(tile.key);
      }
    }
    if (record.fpsForest?.contact)syncFpsForestOwner(record);
    else if(record.fpsForest){standard.enabled=false;record.fpsForest.replacement.enabled=true;}
  }
}

// This specific proof prepares a five-wall CPU recipe; it does not start a worker,
// upload geometry, or consume a generation slot. Foreground dispatch runs first.
function roomForResidencePrewarmProbe() {
  // Only local ground and the enabled canonical source decide safety for
  // this CPU-only recipe. Distant coverage/LOD continues independently.
  return ready && !captureStreamingQuiesced && idleWorkers.length > 0 && !document.hidden;
}

function closeResidenceDoor(){
  const open=residenceOpenDraw;
  if(!open)return;
  residenceOpenDraw=undefined;visibleDoorLightSwitch=undefined;
  if(residenceDraw?.doorSwitchDraw)residenceDraw.doorSwitchDraw.entity.enabled=false;
  if(residenceDraw?.roomLightAppearance)residenceDraw.roomLightAppearance.powered=false;
  const h=residenceDraw?.exteriorHinge;
  if(h&&residenceDraw?.serial===open.serial&&residenceDraw.id===open.id){
    h.entity.enabled=false;
    h.entity.setLocalEulerAngles(0,0,0);
    h.state=startRoomHinge(0,h.depth);
  }
  activePropsPilot?.pilot.dispose();activePropsPilot=undefined;touchInspectionHud?.syncContext();
  const owner=tileCache.get(open.key);
  if(owner?.serial!==open.serial){
    if(open.road&&open.road.original.refCount===0)open.road.original.destroy();
    return;
  }
  if(open.road){
    const {instance,original,replacement,bytes}=open.road;
    instance.mesh=original;
    if(replacement.refCount===0)replacement.destroy();
    owner.bytes-=bytes;cachedGeometryBytes-=bytes;
  }
  if(open.exclusiveDetailInstance){
    const detailEntity=owner.entity.findByName("detail") as pc.Entity|null;
    const instances=detailEntity?.render?.meshInstances;
    if(instances?.length===1&&instances[0]===open.exclusiveDetailInstance&&instances[0].mesh===open.mesh)
      instances[0].visible=true;
  }else{
    open.mesh.setIndices(open.original);
    open.mesh.update(pc.PRIMITIVE_TRIANGLES,false);
  }
}

function prepareResidenceRoadDraw(owner:CachedTile,shell:NonNullable<typeof residenceDraw>):ResidenceRoadDraw|null|undefined {
  const source=owner.residenceRoadSource;
  const structures=owner.entity.findByName("structures") as pc.Entity|null;
  const instance=structures?.render?.meshInstances[0];
  // null means definitely no cut; undefined means wait for the mesh or GPU
  // admission. Never turn a busy frame into permission to show unclipped road.
  if(!source)return null;
  if(!instance?.mesh||uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return;
  const [minX,minZ,maxX,maxZ]=shell.room;
  const frame=new LocalRenderFrame(owner.tile.minX+owner.tile.size/2,owner.tile.minZ+owner.tile.size/2);
  const cut=clipResidenceRoadGeometry(source.geometry,source.ranges,(x,z)=>{
    const point=frame.renderToSource(x,z),p=shell.placement.fromWorld({...point,y:0});
    return {x:p.acrossM,z:p.inwardM};
  },{minX,maxX,minZ,maxZ});
  if(!cut)return null;
  const bytes=estimateGeometryBytes({mesh:cut.geometry});
  const {cpuBytes,gpuBytes}=terrainAdmissionEstimate();
  if(!streamingMemoryReservationFits(cpuBytes,gpuBytes,bytes,streamingBudget))return;
  const replacement=makeGeometryMesh(cut.geometry);
  if(!replacement)return;
  owner.bytes+=bytes;cachedGeometryBytes+=bytes;
  uploadsThisFrame++;
  maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
  return {instance,original:instance.mesh,replacement,bytes,triCount:cut.changedTriangles};
}

function residenceCameraAccess(source:ResidenceInteriorSource){
  const actor=getProtagonistCode(),cached=residenceCameraGrant;
  if(cached?.source===source&&cached.actor===actor)return cached.result;
  const result=simulation.residenceCameraAccess(actor,source);
  residenceCameraGrant={source,actor,result};
  return result;
}

function residenceDoorMode(source:ResidenceInteriorSource){
  return inspectDoorMode(residenceCameraAccess(source).ok,debugMode.enabled,Boolean(source.closedLeafDetailRange));
}
function reachableResidenceDoor(view:InspectionSession,lockedFarmsteadOnly=false){
  if(!view.pose.grounded||residenceOpenDraw)return;
  const p=inspectionViewPoint(view.frame,view.pose);
  let nearest:(ResidenceDoorIntent&{distance:number})|undefined;
  for(const key of inspectionFocusKeys){
    const owner=tileCache.get(key);
    if(!owner?.entity.enabled||owner.workerSeed!==WORLD_SEED||!owner.entity.findByName("detail")?.enabled||
      !inspectionDetail?.get(key,owner.serial))continue;
    for(const source of owner.residenceInteriorSources??[]){
      if(!source.closedLeafDetailRange)continue;
      const d=residenceDoorReach(source,p.x,p.z);
      if(d===undefined||(nearest&&d>=nearest.distance)||(lockedFarmsteadOnly&&!source.farmsteadInteriorPilot&&!source.watchhouseInteriorPilot&&!source.forgeInteriorPilot&&!source.butcherInteriorPilot))continue;
      const denied=residenceDoorMode(source)==="denied";
      if(lockedFarmsteadOnly?!denied:denied)continue;
      // Grounded outside approach must be physically clear to the real frame,
      // without asking the capsule to cross the still-closed leaf.
      const x=wrapX(source.entranceX+.52*source.sinYaw*source.unitsPerMetreX);
      const z=source.entranceZ+.52*source.cosYaw*source.unitsPerMetreZ;
      const r=view.frame.sourceToRender(x,z,0),m=CANONICAL_METRES_PER_SOURCE_UNIT;
      const feet={x:r.x*m,z:r.z*m,y:view.pose.feet.y};
      if(view.world.clear(view.pose.feet,feet,INSPECTION_BODY)!==true)continue;
      nearest={key,id:source.interiorId,serial:owner.serial,frame:view.frame,distance:d};
    }
  }
  return nearest;
}
function sameResidenceIntent(a:ResidenceDoorIntent|undefined,b:ResidenceDoorIntent|undefined){
  return Boolean(a&&b&&a.key===b.key&&a.id===b.id&&a.serial===b.serial&&a.frame===b.frame);
}
function residenceEntryFailure(target:ResidenceDoorIntent|undefined){
  if(!target)return;
  if(sameResidenceIntent(failedResidenceDraw?.intent,target))return failedResidenceDraw?.reason;
  const source=tileCache.get(target.key)?.residenceInteriorSources?.find(s=>s.interiorId===target.id);
  return source&&residencePrewarm.failedReason(source.interiorId,source.recipeVersion);
}

/** The interior leaf belongs to the active residence. A swept approach on
 * the same side of the leaf prevents offers through solid partitions. */
function reachableInteriorDoor(view:InspectionSession,aimed=false){
  const draw=residenceDraw,open=residenceOpenDraw;
  if(!view.pose.grounded||!draw||(!draw.plan.roomPlan&&!draw.plan.upperRoomPlan&&!draw.plan.fortificationRoomPlans?.length)||!open||open.frame!==view.frame||
     open.id!==draw.id||open.serial!==draw.serial||!draw.entity.enabled||
     tileCache.get(draw.key)?.serial!==draw.serial)return;
  const point=inspectionViewPoint(view.frame,view.pose),p=draw.placement.fromWorld({...point,y:view.pose.feet.y});
  const [left,near,right,far]=draw.room;
  const doors=residenceDoorsOnFloor(draw.plan,p.aboveFloorM);
  if(!doors.length||p.acrossM<=left||p.acrossM>=right||
     p.inwardM<=near||p.inwardM>=far)return;
  // The shared mobile action has no clicked world-space target. Match its
  // displayed offer and its tap to the visible camera ray, not the nearest
  // leaf behind the player in a symmetric I corridor. Exterior reach remains
  // unchanged and desktop E retains its existing nearest-door behavior.
  const ahead=(aimed||view.touch)?draw.placement.fromWorld({...inspectionViewPoint(view.frame,view.pose,1),y:view.pose.feet.y}):undefined;
  return selectReachableRoomDoor(doors,p,ahead,view.pose.pitch,key=>draw.openedRooms.has(key),point=>{
    const target=draw.placement.toWorld(point.x,point.z,p.aboveFloorM);
    const local=view.frame.sourceToRender(target.x,target.z,target.y),m=CANONICAL_METRES_PER_SOURCE_UNIT;
    return view.world.clear(view.pose.feet,{x:local.x*m,z:local.z*m,y:target.y},INSPECTION_BODY)===true;
  });
}

function updateResidenceRoomHinges(view:InspectionSession,dt:number,keys?:InspectionKeys){
  const draw=residenceDraw,open=residenceOpenDraw;
  if(!draw||(!draw.hinges.size&&!draw.exteriorHinge)||open?.frame!==view.frame||open.id!==draw.id||open.serial!==draw.serial)return;
  const local=(x:number,z:number)=>draw.placement.fromWorld({
    ...view.frame.renderToSource(x/CANONICAL_METRES_PER_SOURCE_UNIT,z/CANONICAL_METRES_PER_SOURCE_UNIT),y:view.pose.feet.y});
  const feet=view.pose.feet,p=local(feet.x,feet.z),yaw=view.pose.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
  const f=keys?(keys.analog?.forward??Number(keys.forward)-Number(keys.back)):0;
  const t=keys?(keys.analog?.strafe??Number(keys.right)-Number(keys.left)):0;
  const probe=local(feet.x+(s*f+c*t)*.1,feet.z+(-c*f+s*t)*.1);
  const exterior=draw.exteriorHinge;
  if(exterior?.entity.enabled){
    const next=advanceRoomHinge(exterior.state,dt,{across:Math.abs(p.aboveFloorM)<=2.5?p.acrossM-exterior.left:1000,depth:p.inwardM-exterior.depth,
      dx:(probe.acrossM-p.acrossM)*10,dz:(probe.inwardM-p.inwardM)*10,
      radius:INSPECTION_BODY.radiusM*Math.SQRT2},exterior.width);
    if(next.angle!==exterior.state.angle)exterior.entity.setLocalEulerAngles(0,next.angle,0);
    exterior.state=next;
  }
  for(const [key,h] of draw.hinges){
    if(!draw.openedRooms.has(key)){
      if(uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)continue;
      const used=draw.roomLeaves.filter(r=>r.doorKey===key||draw.openedRooms.has(r.doorKey));
      const all=draw.geometry.indices,indices=new Uint32Array(all.length-used.reduce((n,r)=>n+r.end-r.start,0));
      let from=0,to=0;
      for(const range of used){
        const span=all.subarray(from,range.start);
        indices.set(span,to);to+=span.length;from=range.end;
      }
      indices.set(all.subarray(from),to);
      draw.mesh.setIndices(indices);draw.mesh.update(pc.PRIMITIVE_TRIANGLES,false);
      draw.openedRooms.add(key);h.entity.enabled=true;
      caveDidUpload();
    }
    if(Math.abs(p.aboveFloorM-(residenceDoorFloorYM(draw.plan,h.portal)??Infinity))>.35)continue;
    // A horizontal square swept body projects at most sqrt(2) times its half width.
    const next=advanceRoomHinge(h.state,dt,roomDoorPlayer(h.portal,p,probe,INSPECTION_BODY.radiusM*Math.SQRT2),h.width);
    if(next.angle!==h.state.angle)h.entity.setLocalEulerAngles(0,next.angle,0);
    h.state=next;
  }
}

function offerResidenceDoor(aimedInteriorOnly=false,expectedRoomDoorKey?:string){
  const view=inspection,roomTarget=view&&reachableInteriorDoor(view,aimedInteriorOnly),draw=residenceDraw;
  if(expectedRoomDoorKey!==undefined&&roomTarget?.doorKey!==expectedRoomDoorKey)return false;
  if(roomTarget&&draw&&view){
    if(draw.hinges.has(roomTarget.doorKey))return true;
    const owner=tileCache.get(draw.key),material=homeInteriorSurfaceMaterial,range=draw.roomLeaves.find(r=>r.doorKey===roomTarget.doorKey);
    const portal=residenceDoorPartitions(draw.plan).find(p=>p.doorKey===roomTarget.doorKey);
    if(!owner||owner.serial!==draw.serial||!material||!range||!portal||
       uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return false;
    const g=draw.geometry,indices=g.indices.slice(range.start,range.end);
    const min=Math.min(...indices),max=Math.max(...indices)+1;
    const frame=new LocalRenderFrame(owner.tile.minX+owner.tile.size/2,owner.tile.minZ+owner.tile.size/2);
    const hinge=roomDoorPoint(portal,portal.opening.left,0),at=draw.placement.toWorld(hinge.x,hinge.z,residenceDoorFloorYM(draw.plan,portal)!),pivot=frame.sourceToRender(at.x,at.z,at.y);
    const positions=g.positions.slice(min*3,max*3);
    for(let i=0;i<positions.length;i+=3){positions[i]-=pivot.x;positions[i+1]-=pivot.y;positions[i+2]-=pivot.z;}
    for(let i=0;i<indices.length;i++)indices[i]-=min;
    const geometry={positions,indices,normals:g.normals.slice(min*3,max*3),colors:g.colors.slice(min*4,max*4)};
    const bytes=estimateGeometryBytes({mesh:geometry}),memory=terrainAdmissionEstimate();
    if(!streamingMemoryReservationFits(memory.cpuBytes,memory.gpuBytes,bytes,streamingBudget))return false;
    const name="roomHinge"+draw.hinges.size;
    const mesh=uploadGeometry(geometry,draw.entity,name,material);
    const entity=draw.entity.findByName(name) as pc.Entity|null;
    if(!mesh||!entity?.render){entity?.destroy();return false;}
    entity.enabled=false;
    entity.render.castShadows=draw.entity.render?.castShadows===true;
    entity.setLocalPosition(pivot.x,pivot.y,pivot.z);
    const point=inspectionViewPoint(view.frame,view.pose);
    const player=draw.placement.fromWorld({...point,y:view.pose.feet.y});
    const side=roomDoorCoordinates(portal,player);
    draw.hinges.set(roomTarget.doorKey,{entity,state:startRoomHinge(side.normal,side.plane),
      portal,width:portal.opening.right-portal.opening.left});
    owner.bytes+=bytes;draw.bytes+=bytes;cachedGeometryBytes+=bytes;
    caveDidUpload();
    return true;
  }
  if(caveDraw?.open)return false;
  if(aimedInteriorOnly)return offerCaveDoor(true);
  if(pendingResidenceDoor&&inspection?.frame===pendingResidenceDoor.frame)return true;
  const target=inspection&&reachableResidenceDoor(inspection);
  if(!target)return offerCaveDoor(false);
  if(residenceEntryFailure(target))return false;
  pendingResidenceDoor=target;
  return true;
}
const residenceRoomLightSession=createResidenceRoomLightSession();
let visibleDoorLightSwitch:{draw:NonNullable<typeof residenceDraw>;value:DoorLightSwitch}|undefined;
function currentDoorLightOwner(){
  const view=inspection,draw=residenceDraw,open=residenceOpenDraw;
  if(!view||!draw?.dressingStream||!draw.roomLightAccess||!draw.entity.enabled||open?.debugOnly||
     draw.lightViewActor!==undefined&&draw.lightViewActor!==getProtagonistCode()||
     open?.frame!==view.frame||open.key!==draw.key||open.id!==draw.id||open.serial!==draw.serial)return;
  const owner=tileCache.get(draw.key),source=owner?.residenceInteriorSources?.find(s=>s.interiorId===draw.id);
  if(!owner?.entity.enabled||owner.serial!==draw.serial||owner.workerSeed!==WORLD_SEED||!source)return;
  const access=residenceCameraAccess(source);
  return access.ok&&access.scope==="camera-only"?{draw,owner,view}:undefined;
}
function syncPhysicalDoorLights(){
  const current=currentDoorLightOwner();
  if(!current||!current.draw.doorSwitchPlans?.length){if(residenceDraw?.doorSwitchDraw)residenceDraw.doorSwitchDraw.entity.enabled=false;return;}
  const {draw,owner,view}=current;let plans=draw.doorSwitchPlans!;const states=draw.dressingStream!.lightSwitches(),enabled=(key:string)=>states.some(s=>s.roomKey===key&&s.enabled);
  let signature=plans.map(s=>enabled(s.roomKey)?"1":"0").join("");
  if(draw.doorSwitchDraw){
    const model=draw.doorSwitchDraw;model.entity.enabled=true;
    if(model.signature!==signature){model.mesh.setColors32(doorSwitchColours(model.geometry,enabled));model.mesh.update(pc.PRIMITIVE_TRIANGLES,false);model.signature=signature;}
    return;
  }
  if(!homeInteriorSurfaceMaterial||uploadsThisFrame>=streamingBudget.maxUploadsPerFrame||performance.now()<(draw.doorSwitchRetryAt??0))return;
  const worldPoint=(p:{acrossM:number;inwardM:number;aboveFloorM:number})=>{
    const q=draw.placement.toWorld(p.acrossM,p.inwardM,p.aboveFloorM),r=view.frame.sourceToRender(q.x,q.z,q.y),m=CANONICAL_METRES_PER_SOURCE_UNIT;
    return {x:r.x*m,y:q.y,z:r.z*m};
  };
  const verified:DoorLightSwitch[]=[],pendingFaces:DoorLightSwitch[]=[];
  for(const mounts of groupDoorSwitchMounts(plans)){let facePending=false;
   for(const s of mounts){
    const front=roomDoorPoint(s.portal,s.along,s.side*.14),back=roomDoorPoint(s.portal,s.along,-s.side*.14),y=s.centre.aboveFloorM;
    const backed=view.world.clear(worldPoint({acrossM:front.x,inwardM:front.z,aboveFloorM:y}),worldPoint({acrossM:back.x,inwardM:back.z,aboveFloorM:y}),{...INSPECTION_BODY,radiusM:.015,heightM:.03});
    if(backed!==false){facePending||=backed===undefined;continue;}
    const result=certifyDoorSwitchStance(s,feet=>{
      const stand=worldPoint(feet),ground=view.world.ground(stand.x,stand.z,INSPECTION_BODY.radiusM,stand.y+.1);
      if(!ground)return undefined;
      if(!ground.walkable||Math.abs(ground.heightM-stand.y)>.03)return false;
      stand.y=ground.heightM;
      const body=view.world.clear(stand,stand,INSPECTION_BODY);if(body!==true)return body;
      const eye={...feet,aboveFloorM:feet.aboveFloorM+INSPECTION_BODY.eyeHeightM},from=worldPoint(eye);from.y-=.025;
      let ray:boolean|undefined=false;
      const hit=aimedDoorLightSwitch([s],feet,eye,s.centre,t=>{
        const to=worldPoint(t);to.y-=.025;
        ray=view.world.clear(from,to,{...INSPECTION_BODY,radiusM:.025,heightM:.05});return ray===true;
      });
      return hit?true:ray===undefined?undefined:false;
    });
    if(result.value){verified.push(result.value);facePending=false;break;}else facePending||=result.pending;
   }
   if(facePending)pendingFaces.push(mounts[0]);
  }
  // Unresolved optional duplicate faces cannot stall a real verified door
  // and circuit. Wait only for a still-unrepresented room or doorway.
  if(pendingFaces.some(f=>!verified.some(s=>s.roomKey===f.roomKey)||!verified.some(s=>s.doorKey===f.doorKey))){draw.doorSwitchRetryAt=performance.now()+1000;return;}
  plans=draw.doorSwitchPlans=verified;if(!plans.length)return;
  signature=plans.map(s=>enabled(s.roomKey)?"1":"0").join("");
  const frame=new LocalRenderFrame(owner.tile.minX+owner.tile.size/2,owner.tile.minZ+owner.tile.size/2);
  const geometry=makeDoorSwitchGeometry(plans,(x,z,y)=>{const q=draw.placement.toWorld(x,z,y);return frame.sourceToRender(q.x,q.z,q.y);});
  const display={...geometry.geometry,colors:doorSwitchColours(geometry,enabled)};
  const bytes=estimateGeometryBytes({mesh:display}),memory=terrainAdmissionEstimate();
  if(!streamingMemoryReservationFits(memory.cpuBytes,memory.gpuBytes,bytes,streamingBudget))return;
  const name="residenceDoorLightSwitches",mesh=uploadGeometry(display,draw.entity,name,homeInteriorSurfaceMaterial),entity=draw.entity.findByName(name) as pc.Entity|null;
  if(!mesh||!entity?.render){entity?.destroy();return;}
  entity.render.castShadows=false;entity.render.receiveShadows=true;
  draw.doorSwitchDraw={entity,mesh,geometry,signature};draw.bytes+=bytes;owner.bytes+=bytes;cachedGeometryBytes+=bytes;caveDidUpload();
}
function currentDoorLightSwitchOffer(){
  if(vrInspection?.busy)return; // Preserve the existing immersive door input until headset ray proof.
  const current=currentDoorLightOwner();
  if(!current?.view.pose.grounded||!current.draw.doorSwitchDraw?.entity.enabled||!current.draw.doorSwitchPlans)return;
  const {draw,view}=current,line=inspectionViewLine(view.frame,view.pose);
  const feet=draw.placement.fromWorld({...line.eye,y:view.pose.feet.y}),eye=draw.placement.fromWorld({...line.eye,y:line.eyeM}),look=draw.placement.fromWorld({...line.look,y:line.lookM});
  const value=aimedDoorLightSwitch(draw.doorSwitchPlans!,feet,eye,look,target=>{
    const q=draw.placement.toWorld(target.acrossM,target.inwardM,target.aboveFloorM),r=view.frame.sourceToRender(q.x,q.z,q.y),m=CANONICAL_METRES_PER_SOURCE_UNIT;
    return view.world.clear({x:view.pose.feet.x,y:line.eyeM-.025,z:view.pose.feet.z},{x:r.x*m,y:q.y-.025,z:r.z*m},{...INSPECTION_BODY,radiusM:.025,heightM:.05})===true;
  });
  return value?{draw,value}:undefined;
}
function offerPhysicalDoorLight(expected?:{draw:NonNullable<typeof residenceDraw>;value:DoorLightSwitch}){
  const offer=currentDoorLightSwitchOffer();
  if(!offer||expected&&(offer.draw!==expected.draw||offer.value!==expected.value))return false;
  const stream=offer.draw.dressingStream!,state=stream.lightSwitches().find(r=>r.roomKey===offer.value.roomKey);
  if(!state||!stream.setRoomLight(state.roomKey,!state.enabled))return false;
  offer.draw.saveRoomLight?.(state.roomKey,state.enabled,!state.enabled);
  syncPhysicalDoorLights();syncResidenceLightControls();return true;
}
let residenceLightPanel:HTMLElement|undefined,residenceLightMenu:HTMLElement|undefined,residenceLightTitle:HTMLButtonElement|undefined;
let residenceLightOpen=false,residenceLightOwner="",residenceLightSignature="";
function currentResidenceLightBoard(){
  const view=inspection,draw=residenceDraw,open=residenceOpenDraw;
  if(!view?.pose.grounded||!draw?.dressingStream||!draw.roomLightAccess||!draw.entity.enabled||
     open?.frame!==view.frame||open.key!==draw.key||open.id!==draw.id||open.serial!==draw.serial)return;
  if(draw.lightViewActor!==undefined&&draw.lightViewActor!==getProtagonistCode())return;
  const owner=tileCache.get(draw.key);if(!owner?.entity.enabled||owner.serial!==draw.serial||owner.workerSeed!==WORLD_SEED)return;
  const pt=inspectionViewPoint(view.frame,view.pose),local=draw.placement.fromWorld({...pt,y:view.pose.feet.y});
  // Central switch board is usable only inside the actual entrance hall at
  // arm's reach. Not a global settings switch or access bypass.
  if(local.inwardM<.13||local.inwardM>1.85||Math.abs(local.acrossM)>1.5||Math.abs(local.aboveFloorM)>.45)return;
  return draw;
}
function toggleResidenceLightBoard(){
  if(!currentResidenceLightBoard())return false;
  residenceLightOpen=!residenceLightOpen;syncResidenceLightControls();return true;
}
function switchResidenceRoom(index:number,expectedOpen?:NonNullable<typeof residenceOpenDraw>,expectedRoomKey?:string){
  const draw=currentResidenceLightBoard(),state=draw?.dressingStream?.lightSwitches()[index];
  if(!state||!residenceLightOpen||expectedOpen&&expectedOpen!==residenceOpenDraw||
     expectedRoomKey!==undefined&&expectedRoomKey!==state.roomKey)return false;
  if(!draw!.dressingStream!.setRoomLight(state.roomKey,!state.enabled))return false;
  // Only the actual accepted switch, never opening the control or streaming.
  draw!.saveRoomLight?.(state.roomKey,state.enabled,!state.enabled);
  syncResidenceLightControls();return true;
}
function syncResidenceLightControls(){
  const draw=currentResidenceLightBoard();
  if(!draw){if(residenceLightPanel)residenceLightPanel.hidden=true;residenceLightOpen=false;residenceLightOwner="";residenceLightSignature="";return;}
  const key=draw.id+"/"+draw.serial;
  if(key!==residenceLightOwner){residenceLightOwner=key;residenceLightOpen=false;residenceLightSignature="";}
  if(!residenceLightPanel){
    const panel=document.createElement("section"),title=document.createElement("button"),menu=document.createElement("div");
    panel.id="residence-room-lights";panel.setAttribute("aria-label","Entrance room light controls");
    Object.assign(panel.style,{position:"fixed",left:"14px",top:"125px",zIndex:"35",maxWidth:"260px",background:"#171c18ee",color:"white",padding:"8px",borderRadius:"8px",border:"1px solid #9e895c",font:"14px system-ui"});
    Object.assign(title.style,{minHeight:"44px",color:"inherit",background:"transparent",border:"1px solid #9e895c",borderRadius:"5px",padding:"6px 10px"});
    title.type="button";title.addEventListener("click",toggleResidenceLightBoard);
    menu.hidden=true;panel.append(title,menu);document.body.append(panel);residenceLightPanel=panel;residenceLightTitle=title;residenceLightMenu=menu;
  }
  residenceLightPanel.hidden=false;residenceLightTitle!.textContent=inspection?.touch?"Room lights":"Room lights (L)";
  residenceLightTitle!.setAttribute("aria-expanded",String(residenceLightOpen));residenceLightMenu!.hidden=!residenceLightOpen;
  if(!residenceLightOpen)return;
  const states=draw.dressingStream!.lightSwitches(),signature=JSON.stringify(states);
  if(signature===residenceLightSignature)return;residenceLightSignature=signature;
  const boardOpen=residenceOpenDraw;
  const buttons=states.map((row,i)=>{const b=document.createElement("button");b.type="button";b.setAttribute("aria-pressed",String(row.enabled));
    b.textContent=`${i+1}. ${row.label}: ${row.enabled?"ON":"OFF"}`;
    Object.assign(b.style,{display:"block",width:"100%",minHeight:"44px",marginTop:"4px",color:"white",background:row.enabled?"#43533d":"#454545",border:"1px solid #9e895c",borderRadius:"4px",textAlign:"left"});
    b.addEventListener("click",()=>switchResidenceRoom(i,boardOpen,row.roomKey));return b;});
  residenceLightMenu!.replaceChildren(...buttons);
}
type MobileInteriorOffer={doorKey:string;id:string;serial:number;frame:InspectionSession["frame"]};
let visibleMobileInteriorOffer:MobileInteriorOffer|undefined,pendingMobileInteriorOffer:MobileInteriorOffer|undefined;
let pendingMobileInteriorUntil=0,failedMobileInteriorOffer:MobileInteriorOffer|undefined;
const sameMobileInteriorOffer=(a:MobileInteriorOffer|undefined,b:MobileInteriorOffer|undefined)=>
 !!a&&!!b&&a.doorKey===b.doorKey&&a.id===b.id&&a.serial===b.serial&&a.frame===b.frame;
function currentMobileInteriorOffer(view:InspectionSession,doorKey:string):MobileInteriorOffer|undefined {
 const draw=residenceDraw;
 return view.touch&&draw?{doorKey,id:draw.id,serial:draw.serial,frame:view.frame}:undefined;
}
function offerVisibleResidenceDoor(){
 if(visibleDoorLightSwitch)return offerPhysicalDoorLight(visibleDoorLightSwitch);
 const view=inspection;
 if(!view?.touch||!residenceOpenDraw)return offerResidenceDoor();
 const target=reachableInteriorDoor(view),offer=target&&currentMobileInteriorOffer(view,target.doorKey);
 // Do not tap a different door while the prior prompt is still displayed.
 if(!offer||!sameMobileInteriorOffer(offer,visibleMobileInteriorOffer))return false;
 if(offerResidenceDoor(false,offer.doorKey))return true;
 // Upload pressure is transient. Reattempt the same still-visible owner and
 // aimed door for a bounded period; never silently pick a different sibling.
 if(uploadsThisFrame>=streamingBudget.maxUploadsPerFrame){
   pendingMobileInteriorOffer=offer;pendingMobileInteriorUntil=performance.now()+3000;
 }else failedMobileInteriorOffer=offer;
 return false;
}
let nextResidenceDoorActionCheck=0;
function syncResidenceDoorAction(){
  const button=residenceDoorAction,view=inspection,now=performance.now();
  if(!button)return;
  if(!view){visibleDoorLightSwitch=undefined;syncResidenceLightControls();pendingResidenceDoor=undefined;failedResidenceDraw=loggedResidenceFailure=undefined;visibleMobileInteriorOffer=pendingMobileInteriorOffer=failedMobileInteriorOffer=undefined;button.hidden=true;return;}
  if(now<nextResidenceDoorActionCheck)return;
  nextResidenceDoorActionCheck=now+120;syncResidenceLightControls();syncPhysicalDoorLights();
  visibleDoorLightSwitch=currentDoorLightSwitchOffer();
  if(visibleDoorLightSwitch){
    const row=visibleDoorLightSwitch.draw.dressingStream!.lightSwitches().find(r=>r.roomKey===visibleDoorLightSwitch!.value.roomKey);
    if(row){visibleMobileInteriorOffer=pendingMobileInteriorOffer=failedMobileInteriorOffer=undefined;button.hidden=false;button.disabled=false;
      const label="Turn "+(row.enabled?"off ":"on ")+row.label+" light"+(view.touch?"":" (E)");
      if(button.textContent!==label)button.textContent=label;return;}
    visibleDoorLightSwitch=undefined;
  }
  const inside=reachableInteriorDoor(view);
  const offer=inside&&currentMobileInteriorOffer(view,inside.doorKey);
  visibleMobileInteriorOffer=offer;
  if(!sameMobileInteriorOffer(offer,pendingMobileInteriorOffer))pendingMobileInteriorOffer=undefined;
  if(!sameMobileInteriorOffer(offer,failedMobileInteriorOffer))failedMobileInteriorOffer=undefined;
  if(offer&&pendingMobileInteriorOffer){
    if(now>=pendingMobileInteriorUntil){failedMobileInteriorOffer=offer;pendingMobileInteriorOffer=undefined;}
    else if(uploadsThisFrame<streamingBudget.maxUploadsPerFrame){
      if(!offerResidenceDoor(false,offer.doorKey))failedMobileInteriorOffer=offer;
      pendingMobileInteriorOffer=undefined;
    }
  }
  if(inside){
    button.hidden=false;
    button.disabled=Boolean(pendingMobileInteriorOffer);
    const label=pendingMobileInteriorOffer?"Preparing door…":failedMobileInteriorOffer?"Open door (retry)":view.touch?"Open door":"Open door (E)";
    if(button.textContent!==label)button.textContent=label;
    return;
  }
  const target=reachableResidenceDoor(view);
  const undergroundTarget=!target?(pendingCaveDoor??(!residenceOpenDraw&&!caveDraw?.open?reachableCaveDoor(view,false):undefined)):undefined;
  if(undergroundTarget){
    button.hidden=Boolean(caveDraw?.open);button.disabled=Boolean(pendingCaveDoor);
    const doorway=undergroundTarget.kind==="sunken-stair"?"stairway":undergroundTarget.kind;
    const label=pendingCaveDoor?`Preparing ${doorway}.`:view.touch?`Open ${doorway}`:`Open ${doorway} (E)`;
    if(button.textContent!==label)button.textContent=label;
    return;
  }
  if(pendingResidenceDoor&&!sameResidenceIntent(pendingResidenceDoor,target))pendingResidenceDoor=undefined;
  if(failedResidenceDraw&&!sameResidenceIntent(failedResidenceDraw.intent,target))failedResidenceDraw=undefined;
  const failure=residenceEntryFailure(target);
  if(failure&&target){
    if(!sameResidenceIntent(loggedResidenceFailure?.intent,target)||loggedResidenceFailure?.reason!==failure){
      const source=tileCache.get(target.key)?.residenceInteriorSources?.find(s=>s.interiorId===target.id);
      if(source)debugLog.recordResidenceFailure(target.id,source.entranceX,source.entranceZ,failure);
      loggedResidenceFailure={intent:target,reason:failure};
    }
    pendingResidenceDoor=undefined;button.hidden=false;button.disabled=true;
    const label="Room unavailable: "+failure;
    if(button.textContent!==label)button.textContent=label;button.title=failure;return;
  }
  loggedResidenceFailure=undefined;
  button.title="";
  const shell=residenceDraw,owner=target&&tileCache.get(target.key);
  if(pendingResidenceDoor&&target&&shell&&owner&&
    shell.id===target.id&&shell.key===target.key&&shell.serial===target.serial&&owner.serial===shell.serial){
    if(shell.road===undefined){
      // The road mesh is a separate admitted upload. Leave the leaf closed,
      // then install both visual results and activate collision on a later frame.
      shell.road=prepareResidenceRoadDraw(owner,shell);
    }else if(tryResidenceOpen())pendingResidenceDoor=undefined;
  }
  const lockedBarn=!target&&!residenceOpenDraw&&reachableResidenceDoor(view,true);
  button.hidden=(!target&&!lockedBarn)||Boolean(residenceOpenDraw);
  button.disabled=Boolean(pendingResidenceDoor)||Boolean(lockedBarn);
  if(!button.hidden){
    const lockedSource=lockedBarn?tileCache.get(lockedBarn.key)?.residenceInteriorSources?.find(s=>s.interiorId===lockedBarn.id):undefined;
    const label=lockedBarn?(lockedSource?.watchhouseInteriorPilot?"Watchhouse locked":lockedSource?.forgeInteriorPilot?"Forge locked":lockedSource?.butcherInteriorPilot?"Butchery locked":"Barn locked"):pendingResidenceDoor?"Preparing room…":view.touch?"Open door":"Open door (E)";
    if(button.textContent!==label)button.textContent=label;
  }
}

function tryResidenceOpen(){
  const view=inspection,shell=residenceDraw;
  if(!view?.pose.grounded||!shell||residenceOpenDraw||
    shell.road===undefined||uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return false;
  const owner=tileCache.get(shell.key);
  if(!owner?.entity.enabled||owner.serial!==shell.serial||owner.workerSeed!==WORLD_SEED||
     !inspectionDetail?.get(shell.key,shell.serial))return false;
  const detail=owner.entity.findByName("detail") as pc.Entity|null;
  const detailInstance=detail?.enabled?detail.render?.meshInstances[0]:undefined;
  const mesh=detailInstance?.mesh;
  const original=owner.residenceDoorDetail;
  const sources=owner.residenceInteriorSources;
  const source=sources?.find(s=>s.interiorId===shell.id);
  if(!original||!mesh||!source||!sources||residenceDoorMode(source)==="denied")return false;
  const p=inspectionViewPoint(view.frame,view.pose);
  if(residenceDoorReach(source,p.x,p.z)===undefined)return false;
  const needsWalk=shell.plan.storeys>1||Boolean(shell.plan.roomPlan);
  const walk=needsWalk?buildResidenceWalkContact(shell.plan,shell.floorYM,{
    project(x,z,y){
      const p=shell.placement.toWorld(x,z,y), r=view.frame.sourceToRender(p.x,p.z,p.y);
      return {x:r.x*CANONICAL_METRES_PER_SOURCE_UNIT,z:r.z*CANONICAL_METRES_PER_SOURCE_UNIT,y:p.y};
    },
    local(x,z){
      const point=view.frame.renderToSource(x/CANONICAL_METRES_PER_SOURCE_UNIT,z/CANONICAL_METRES_PER_SOURCE_UNIT);
      return shell.placement.fromWorld({...point,y:0});
    },
  },doorKey=>shell.hinges.get(doorKey)?.state.angle??0,source.hasWindowOpenings===true||source.farmsteadInteriorPilot===true||source.watchhouseInteriorPilot===true||source.forgeInteriorPilot===true||source.butcherInteriorPilot===true,
  shell.physicsProps?.length?bounds=>pilotPropSolids(view,shell.id,shell.serial,bounds):undefined):undefined;
  const fail=(reason:string)=>{const intent={key:shell.key,id:shell.id,serial:shell.serial,frame:view.frame};
    if(sameResidenceIntent(pendingResidenceDoor,intent))failedResidenceDraw={intent,reason};
    return false;};
  if(needsWalk&&!walk)return fail("Residence floor or shell is incompatible with the native threshold");
  const leaves=sources.flatMap(s=>s.closedLeafDetailRange?[[...s.closedLeafDetailRange,s.interiorId] as const]:[])
    .sort((a,b)=>a[0]-b[0]);
  const split=residenceLeafDrawSwap(original,leaves,source);
  if(!split)return fail("Residence entry leaf is incompatible");
  const exclusive=split.mode==="hide-exclusive-keep-detail";
  if(exclusive&&(!detailInstance||detail?.render?.meshInstances.length!==1||detailInstance.visible!==true||
     mesh.primitive[0]?.base!==0||mesh.primitive[0]?.count!==original.length))
    return fail("Residence entry leaf is incompatible");
  const road=shell.road??undefined;
  if(road&&road.instance.mesh!==road.original)return false;
  if(!shell.exteriorHinge){
    const leaf=owner.residenceDoorLeaves?.get(source.interiorId), material=detail?.render?.meshInstances[0]?.material;
    if(!leaf)return fail("Residence entry leaf is incompatible");
    if(!(material instanceof pc.StandardMaterial))return false;
    const frame=new LocalRenderFrame(owner.tile.minX+owner.tile.size/2,owner.tile.minZ+owner.tile.size/2);
    // The facade emits the recessed leaf at depth .34; its real width includes
    // the .04 reveal overlap. Match the authored bottom-left edge as pivot.
    const depth=.34,width=shell.placement.closedLeaf.widthM,left=-width*.5;
    const at=shell.placement.toWorld(left,depth,0),pivot=frame.sourceToRender(at.x,at.z,at.y);
    const contact=prepareExteriorLeaf(leaf,pivot,view.frame.patchTransform(owner.tile));
    const bytes=estimateGeometryBytes({mesh:contact.geometry}),memory=terrainAdmissionEstimate();
    if(!streamingMemoryReservationFits(memory.cpuBytes,memory.gpuBytes,bytes,streamingBudget))return false;
    const name="entranceHinge",created=uploadGeometry(contact.geometry,shell.entity,name,material);
    const entity=shell.entity.findByName(name) as pc.Entity|null;
    if(!created||!entity?.render){entity?.destroy();return false;}
    entity.enabled=false;
    entity.render.castShadows=detail?.render?.castShadows===true;
    entity.setLocalPosition(pivot.x,pivot.y,pivot.z);
    shell.exteriorHinge={entity,state:startRoomHinge(0,depth),left,depth,width,contact,frame:view.frame};
    owner.bytes+=bytes;shell.bytes+=bytes;cachedGeometryBytes+=bytes;
    caveDidUpload();
    // Keep the original closed visual and contact until the next admitted
    // index upload can atomically activate this prepared hinge.
    return false;
  }
  const hinge=shell.exteriorHinge,point=shell.placement.fromWorld({...p,y:view.pose.feet.y});
  if(hinge.frame!==view.frame){
    const leaf=owner.residenceDoorLeaves?.get(source.interiorId);
    if(!leaf)return false;
    const tileFrame=new LocalRenderFrame(owner.tile.minX+owner.tile.size/2,owner.tile.minZ+owner.tile.size/2);
    const at=shell.placement.toWorld(hinge.left,hinge.depth,0),pivot=tileFrame.sourceToRender(at.x,at.z,at.y);
    hinge.contact=prepareExteriorLeaf(leaf,pivot,view.frame.patchTransform(owner.tile));
    hinge.frame=view.frame;
  }
  hinge.state=startRoomHinge(point.inwardM,hinge.depth);
  hinge.entity.setLocalEulerAngles(0,0,0);
  // A sole native leaf has no other indices to preserve. Keep the exact
  // original buffer/entity for closing and collision, hide only this current
  // instance. The existing hinge becomes the sole visible replacement.
  if(exclusive)detailInstance!.visible=false;
  else{
    mesh.setIndices(split.remainder);
    mesh.update(pc.PRIMITIVE_TRIANGLES,false);
    uploadsThisFrame++;
    maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
  }
  if(road)road.instance.mesh=road.replacement;
  shell.road=undefined; // transferred, not another retained copy
  residenceOpenDraw={key:shell.key,serial:shell.serial,id:shell.id,mesh,original,...(exclusive?{exclusiveDetailInstance:detailInstance}:{}),road,walk,frame:view.frame,debugOnly:residenceDoorMode(source)==="debug"};
  hinge.entity.enabled=true;
  const lightActor=getProtagonistCode(),lightDebug=residenceOpenDraw.debugOnly;
  if(shell.themedPacket&&owner.workerSeed===WORLD_SEED&&(!shell.dressingStream||shell.lightViewActor!==lightActor||shell.lightViewDebug!==lightDebug)){
    const packet=shell.themedPacket;
    // Share the authoritative packet already retained by the dressing closure.
    shell.homeResidentPacket=packet;
    shell.themedPacket=undefined;
    shell.saveRoomLight=undefined;
    shell.themed=undefined;
    // Existing stream closures already retain this exact packet. Preserve the
    // pointer for authority-changing ordinary reentry only; same actor/mode
    // retains admitted props, and special pilots keep their old lifecycle.
    if(ordinaryResidenceLightOwner(source)){
      shell.themedPacket=packet;shell.lightViewActor=lightActor;shell.lightViewDebug=lightDebug;
    }
    const installed={tileKey:packet.tileKey,serial:owner.serial,seed:owner.workerSeed,interiorId:shell.id};
    const opened={tileKey:residenceOpenDraw.key,serial:residenceOpenDraw.serial,seed:WORLD_SEED,interiorId:residenceOpenDraw.id};
    const access=residenceCameraAccess(source);
    // Validate the installed source owner independently; this is NOT an access grant to the viewer.
    const canonicalHomeOwner=Boolean(source.ownerId&&simulation.residenceCameraAccess(source.ownerId,source).ok);
    // The stock generic renderer emits floor, roof, partitions, windows
    // and stairs only; its known Millwell furnished pack uses its own audit.
    // A new furniture/fixture emitter must supply its real occupancy first.
    const currentDressingAuthority=()=>{
      const open=residenceOpenDraw,current=tileCache.get(shell.key);
      if(residenceDraw!==shell||!shell.entity.enabled||current!==owner||!owner.entity.enabled||
         owner.workerSeed!==WORLD_SEED||owner.serial!==shell.serial||open?.frame!==inspection?.frame||
         open?.key!==shell.key||open.serial!==shell.serial||open.id!==shell.id)return;
      const currentAccess=residenceCameraAccess(source);
      const ordinary=currentAccess.ok&&currentAccess.scope==="camera-only"?currentAccess:undefined;
      // The already-open native Debug view is a distinct read-only renderer
      // receipt; never substitute its canonical owner for the actual viewer.
      const debugReadOnly=debugHomeDressingView(installed,opened,open.debugOnly,debugMode.enabled,canonicalHomeOwner);
      if(!ordinary&&!debugReadOnly)return;
      return {open,ordinary,debugReadOnly};
    };
    const genericDressingInput=(authority:NonNullable<ReturnType<typeof currentDressingAuthority>>,roomKeys?:ReadonlySet<string>):GenericHomeDressingInput=>({
      tile:owner.tile,packet,source,installed,opened,access:authority.ordinary,debugReadOnly:authority.debugReadOnly,roomKeys,
      layoutFacts:packet.shell.storeys===2&&source.ownerId?{identity:simulation.residentIdentityByCode(source.ownerId)}:undefined,
      inventory:{stamp:installed,complete:true,fixtures:[]}});
    const generate=(roomKeys?:ReadonlySet<string>)=>{
      const authority=currentDressingAuthority();
      if(!authority)return [];
      if(packet.livedIn)return residenceDressingRuntime(packet,installed,opened,roomKeys);
      if(source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot||packet.physicsProps?.length)return [];
      return planGenericHomeDressing(genericDressingInput(authority,roomKeys));
    };
    // First bounded native descriptor family. Only the selected admitted
    // room is read; current lease and measured shell are rechecked each time.
    const dressingProvider=source.layoutHints?.houseType==="shack"&&packet.shell.storeys===1&&!packet.livedIn&&!packet.physicsProps?.length&&
      !source.watchhouseInteriorPilot&&!source.forgeInteriorPilot&&!source.butcherInteriorPilot?{
      lease:()=>currentDressingAuthority()?.open,
      load:async(room:ReturnType<typeof residenceDressingRooms>[number])=>{
        const authority=currentDressingAuthority();
        if(!authority)return;
        const prepared=prepareGenericHomeDressingRecord(genericDressingInput(authority,new Set([room.key])));
        if(!prepared||prepared.input.room.key!==room.key)return;
        const result=await readResidenceDressingFoundation(foundationCache(),prepared.input,{version:RESIDENCE_DRESSING_FOUNDATION_VERSION+"/"+source.recipeVersion});
        if(currentDressingAuthority()?.open!==authority.open)return;
        console.info("World cache: residence dressing "+result.source+" "+room.key);
        return prepared.project(result.rows);
      }
    }:undefined;
    shell.roomLightAccess=access.ok&&access.scope==="camera-only"||Boolean((source.chateauInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot)&&residenceOpenDraw.debugOnly);
    const appearance=!shell.roomLightAccess&&residenceOpenDraw.debugOnly&&source.ownerId?
      certifyReadOnlyResidenceLight(source,installed,opened,true,false,simulation.residenceCameraAccess(source.ownerId,source)):undefined;
    shell.roomLightAppearance=appearance;
    const lightCurrent=()=>{
      const open=residenceOpenDraw,active=tileCache.get(shell.key);
      return residenceDraw===shell&&shell.entity.enabled&&shell.roomLightAccess===true&&
        (!ordinaryResidenceLightOwner(source)||getProtagonistCode()===lightActor)&&
        open?.id===shell.id&&open.key===shell.key&&open.serial===shell.serial&&open.frame===inspection?.frame&&
        active===owner&&active.entity.enabled&&active.workerSeed===WORLD_SEED&&active.serial===shell.serial;
    };
    const wholeHomeLights=ordinaryResidenceLightOwner(source)&&Boolean(shell.roomLightAccess||appearance);
    // Native lamp support is checked once per room for this installed packet,
    // shared between switch admission and the complete house lamp roster.
    const nativeRoomLamps=new Map<string,ReturnType<typeof residenceRoomPendant>>();
    const roomLamp=(room:Parameters<typeof residenceRoomPendant>[2])=>{
      if(!nativeRoomLamps.has(room.key))nativeRoomLamps.set(room.key,residenceRoomPendant(packet,owner.tile,room,shell.id));
      return nativeRoomLamps.get(room.key);
    };
    const lightCirculation=!source.keepInteriorPilot&&!source.watchhouseInteriorPilot&&!source.forgeInteriorPilot&&!source.butcherInteriorPilot&&!source.chateauInteriorPilot;
    const lightCampaign=campaignIdentity?.seed===WORLD_SEED?campaignIdentity:undefined;
    const lightDeltas=lightCampaign&&lightCirculation&&(appearance||access.ok&&access.scope==="camera-only"&&!residenceOpenDraw.debugOnly)
      ?createResidenceRoomLightDeltas((()=>{try{return globalThis.localStorage;}catch{return undefined;}})(),
        {campaign:lightCampaign.id,seed:lightCampaign.seed,owner:shell.id}):undefined;
    const durableLight=appearance?undefined:lightDeltas;
    if(durableLight)shell.saveRoomLight=(key,wasEnabled,enabled)=>{
      if(!lightCurrent()||residenceOpenDraw?.debugOnly||campaignIdentity?.id!==lightCampaign!.id||
        campaignIdentity?.seed!==lightCampaign!.seed)return;
      const currentAccess=residenceCameraAccess(source);if(!currentAccess.ok||currentAccess.scope!=="camera-only")return;
      const write=runEvidenceSafeSave(evidenceClock,()=>{
        // Logical switch may precede admission. Verify the actual native lamp
        // support only on this explicit action; do not stream the rear room.
        const room=[...residenceDressingRooms(packet,shell.id),...residenceCirculationLightRooms(packet,shell.id)].find(r=>r.key===key);
        if(!room||roomLamp(room)?.residenceLight?.roomKey!==key)return "refused";
        const result=wholeHomeLights?durableLight.setChoice(key,enabled,true):durableLight.set(key,wasEnabled,enabled,true);
        // Store the already measured pane-to-room relation only on an accepted
        // manual action. It contains no lamp state or meshes; room deltas own power.
        if(wholeHomeLights&&result!=="refused"){
          const building=buildingGlowTiles.get(shell.key)?.buildings.find(b=>b.code===shell.id);
          if(building?.panes&&validPaneGlowRanges(building.panes,building.geometry,"solid")&&
            (!building.interiorGeometry||validPaneGlowRanges(building.panes,building.interiorGeometry,"spill"))){
            const signature=paneSignature(building),old=knownPaneCircuits.get(shell.id),rooms=[...residenceDressingRooms(packet,shell.id),...residenceCirculationLightRooms(packet,shell.id)];
            const plan=old?.signature===signature?undefined:residencePaneCircuitPlan({width:2*source.halfWidthM,depth:2*source.halfDepthM,
              height:source.authoredWallHeightM??0,storeys:source.authoredStoreys??1,thickness:RESIDENCE_OUTER_THICKNESS_M,windows:[...building.panes]},rooms);
            const mapping=old?.signature===signature?old.mapping:plan?new Map(plan.map(row=>[row.paneId,row.roomKey])):undefined;
            const manual=shell.dressingStream?.lightChoices?.();
            if(mapping&&manual)retainSwitchedPaneCircuits(paneCircuitStorage(),{campaign:lightCampaign!.id,seed:WORLD_SEED,owner:shell.id},building,{signature,mapping,manual},true);
          }
        }
        return result;
      });
      evidenceClock=write.state;
      if(write.result==="refused")debugLog.record("room-light-save-refused");
    };
    shell.dressingStream=(source.keepInteriorPilot||source.chateauInteriorPilot)&&residenceOpenDraw.debugOnly?createKeepFloorDressing(packet,owner.tile,source,()=>debugMode.enabled&&residenceOpenDraw?.id===shell.id&&residenceOpenDraw.serial===shell.serial):createResidenceDressingStream(packet,shell.id,generate,d=>{
      const c=d.worldCenter,q=d.worldFront,u=sourceUnitsPerMetreAt(c.z);
      const variant:0|1=d.recipe.condition==="maintained"?0:1;
      const art="visual" in d&&d.visual==="briar-round-stool"&&d.recipe.key==="low-stool"
        ? {family:"residence",kind:"low-stool",variant,visual:d.visual} as const
        : {family:"residence" as const,kind:d.recipe.key,variant};
      return {id:d.id,art,x:c.x,z:c.z,y:c.y,yaw:Math.atan2(wrapX(q.x-c.x)/u.x,(q.z-c.z)/u.z)};
    },room=>shell.roomLightAccess||appearance?roomLamp(room):undefined,false,
      lightCirculation,shell.roomLightAccess||appearance?residenceRoomLightSession.bind(shell.id,appearance?()=>false:lightCurrent,
        lightDeltas&&!wholeHomeLights?keys=>lightDeltas.initialOff(keys):undefined,
        lightDeltas&&wholeHomeLights?keys=>lightDeltas.initialChoices(keys):undefined):undefined,appearance?()=>appearance.powered:undefined,dressingProvider,wholeHomeLights);
    // Only native room-side plates with an actual supported lamp circuit;
    // planning does not admit furniture or manufacture lamp state.
    if(access.ok&&access.scope==="camera-only"&&!residenceOpenDraw.debugOnly&&!shell.doorSwitchDraw)
      shell.doorSwitchPlans=planDoorLightSwitches(packet,shell.id,room=>roomLamp(room)?.residenceLight?.roomKey===room.key);
    // The player just opened the near native leaf; prewarm only the entrance
    // room while outside, not every rear room. The actual source still obeys
    // the existing inside-only camera/owner admission and draw budget.
    if(shell.dressingStream&&point.inwardM<.12&&point.inwardM>=-2&&Math.abs(point.acrossM)<=1.3){
      const period=residenceLightingPeriod(localSecondOfDay(simulation.tick,flatToLonLat(source.centreX,source.centreZ).lon),eveningGlow);
      const props=shell.dressingStream.update({...point,inwardM:.13},performance.now(),true,period);
      if(props.length)shell.themed={id:"residence/"+shell.id,serial:shell.serial,props};
    }
  }
  if(shell.physicsProps?.length&&shell.livedIn) {
    const ownerOpen=residenceOpenDraw,specs=shell.physicsProps,furniture=shell.livedIn;
    void import("./residence-prop-pilot-render.ts").then(({mountResidencePropPilot,readSavedPilotBreaks,saveAcceptedPilotBreak,readSavedPilotMoves,saveAcceptedPilotMove,pilotMoveIsDefault})=>{
      if(residenceOpenDraw!==ownerOpen||residenceDraw!==shell||tileCache.get(shell.key)?.serial!==shell.serial)return;
      const tile=owner.tile,frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
      const campaign=campaignIdentity?.seed===WORLD_SEED?campaignIdentity.id:undefined;
      const scope:PilotSaveScope|undefined=campaign?{campaign,seed:WORLD_SEED,interior:shell.id,specs,
        halfWidthM:furniture.halfWidthM,nearM:furniture.nearM,farM:furniture.farM}:undefined;
      let storage:Storage|undefined;
      try { storage=window.localStorage; }catch { /* The room still works without persistence. */ }
      if(scope&&(pilotFractureSession?.campaign!==campaign||pilotFractureSession?.interior!==shell.id))
        pilotFractureSession={campaign:scope.campaign,interior:shell.id,values:readSavedPilotBreaks(storage,scope)};
      const fractures=scope?pilotFractureSession?.values:undefined;
      const hinge=shell.exteriorHinge,moveAccess=residenceCameraAccess(source);
      const moveScope:PilotMoveScope|undefined=scope&&hinge&&fractures&&!ownerOpen.debugOnly&&moveAccess.ok&&moveAccess.scope==="camera-only"
        ?{...scope,room:furniture,shell:shell.plan,exterior:{left:hinge.left,depth:hinge.depth,width:hinge.width}}:undefined;
      const moves=moveScope&&fractures?readSavedPilotMoves(storage,moveScope,fractures):undefined;
      const pilot=mountResidencePropPilot({parent:shell.entity,device:app.graphicsDevice,specs,table:furniture.table,
        savedFracture:id=>fractures?.get(id),
        savedMove:id=>moves?.get(id),
        saveMove:moveScope&&moves&&fractures?(id,value,peers)=>{
          if(residenceOpenDraw!==ownerOpen||residenceDraw!==shell||tileCache.get(shell.key)?.serial!==shell.serial||
             campaignIdentity?.id!==campaign||campaignIdentity?.seed!==WORLD_SEED||ownerOpen.debugOnly)return;
          const access=residenceCameraAccess(source);if(!access.ok||access.scope!=="camera-only")return;
          const saved=runEvidenceSafeSave(evidenceClock,()=>saveAcceptedPilotMove(storage,moveScope,id,moves.get(id),value,peers,fractures,true));
          evidenceClock=saved.state;
          if(saved.result==="refused")debugLog.record("physics-move-save-refused");
          else if(saved.result==="saved"||saved.result==="unchanged"){
            const spec=specs.find(s=>s.id===id);
            if(spec&&pilotMoveIsDefault(spec,value))moves.delete(id);else moves.set(id,value);
          }
        }:undefined,
        saveFracture(id,value){
          if(residenceOpenDraw===ownerOpen&&residenceDraw===shell&&tileCache.get(shell.key)?.serial===shell.serial&&campaignIdentity?.id===campaign&&campaignIdentity?.seed===WORLD_SEED&&
             scope&&fractures&&fractures.size<4&&!fractures.has(id)){
            fractures.set(id,value);
            const saved=runEvidenceSafeSave(evidenceClock,()=>saveAcceptedPilotBreak(storage,scope,id,value,true));
            evidenceClock=saved.state;
            if(saved.result==="refused")debugLog.record("physics-break-save-refused");
          }
        },
        halfWidthM:furniture.halfWidthM,nearM:furniture.nearM,farM:furniture.farM,
        project(a,b,y){const v=shell.placement.toWorld(a,b,y);return frame.sourceToRender(v.x,v.z,v.y);}});
      activePropsPilot={id:shell.id,serial:shell.serial,pilot};debugLog.record("physics-room-ready");touchInspectionHud?.syncContext();
    }).catch(error=>{debugLog.record("physics-unavailable");console.warn("Millwell physics pilot mount failed",error);});
  }
  return true;
}

function pilotPropSolids(view:InspectionSession,id:string,serial:number,b:InspectionBounds):readonly InspectionSolid[]{
  const active=activePropsPilot,draw=residenceDraw;
  if(!active||active.id!==id||active.serial!==serial||draw?.id!==id||draw.serial!==serial)return [];
  const out:InspectionSolid[]=[];
  for(const v of active.pilot.visual.values()){
    if(v.damage==="broken")continue;
    const [x,y,z]=v.centreM,p=draw.placement.toWorld(x,z,y),r=view.frame.sourceToRender(p.x,p.z,p.y);
    const a=r.x*CANONICAL_METRES_PER_SOURCE_UNIT,c=r.z*CANONICAL_METRES_PER_SOURCE_UNIT,rad=v.radiusM;
    const halfY=v.spec.profile==="vase"?.19:.44;
    const s={minX:a-rad,maxX:a+rad,minZ:c-rad,maxZ:c+rad,minY:p.y-halfY,maxY:p.y+halfY};
    if(s.minX<=b.maxX&&s.maxX>=b.minX&&s.minY<=b.maxY&&s.maxY>=b.minY&&s.minZ<=b.maxZ&&s.maxZ>=b.minZ)out.push(s);
  }
  return out;
}
// Extra VR admission only; the established desktop/mobile path is unchanged.
function currentVrPropPilot(){
  const draw=residenceDraw,open=residenceOpenDraw,active=activePropsPilot,view=inspection;
  if(!draw?.entity.enabled||!open||open.debugOnly||!active||!view?.pose.grounded||
     open.frame!==view.frame||open.id!==draw.id||open.key!==draw.key||open.serial!==draw.serial||
     active.id!==draw.id||active.serial!==draw.serial)return;
  const owner=tileCache.get(draw.key);
  if(!owner?.entity.enabled||owner.serial!==draw.serial||owner.workerSeed!==WORLD_SEED)return;
  const source=owner.residenceInteriorSources?.find(s=>s.interiorId===draw.id);
  if(!source)return;
  const access=residenceCameraAccess(source);
  if(access.ok&&access.scope==="camera-only")return active;
}
function interactNearbyPilotProp(action:"push"|"toss",stillAllowed?:()=>boolean):boolean {
  const draw=residenceDraw,active=activePropsPilot,v=inspection;
  if(!active||!draw||!v?.pose.grounded||active.id!==draw.id||active.serial!==draw.serial||residenceOpenDraw?.frame!==v.frame)return false;
  const local=(d:number)=>{
    const p=inspectionViewPoint(v.frame,v.pose,d);
    return draw.placement.fromWorld({...p,y:v.pose.feet.y});
  };
  const p=local(0),q=local(1),dx=q.acrossM-p.acrossM,dz=q.inwardM-p.inwardM;
  let best:{id:string;distance:number}|undefined;
  const attempts:Array<{slot:string;distance:number;facing:number;clear?:boolean;reachGap?:number}>=[];
  lastPilotPushProbe={across:p.acrossM,depth:p.inwardM,dx,dz,attempts};
  for(const [id,o] of active.pilot.visual){
    if(o.damage==="broken")continue;
    const [x,y,z]=o.centreM,a=x-p.acrossM,b=z-p.inwardM,d=Math.hypot(a,b);
    const attempt:{slot:string;distance:number;facing:number;clear?:boolean;reachGap?:number}=
      {slot:o.spec.slot,distance:d,facing:dx*a+dz*b};
    attempts.push(attempt);
    if(d>1.95||d<.1||attempt.facing<d*.55||Math.abs(y-p.aboveFloorM)>1.6||best&&d>=best.distance)continue;
    // Check a thin, chest-height reach instead of sweeping the walking body
    // into the very collider we are trying to touch. Stop before the target's
    // conservative world-aligned bounds; intervening walls remain blockers.
    const scale=CANONICAL_METRES_PER_SOURCE_UNIT;
    const allowance=o.radiusM*Math.SQRT2+.07;
    const fraction=Math.max(0,1-allowance/d);
    const reachHeight=o.spec.slot==="table-vase"?Math.max(.20,Math.min(1.2,y-p.aboveFloorM-.035)):.20;
    const probe=draw.placement.toWorld(p.acrossM+a*fraction,p.inwardM+b*fraction,p.aboveFloorM+reachHeight);
    const r=v.frame.sourceToRender(probe.x,probe.z,probe.y);
    const nearBody={x:v.pose.feet.x,y:v.pose.feet.y+reachHeight,z:v.pose.feet.z};
    attempt.reachGap=allowance;
    attempt.clear=v.world.clear(nearBody,{x:r.x*scale,y:probe.y,z:r.z*scale},{...INSPECTION_BODY,radiusM:.035,heightM:.08})===true;
    if(!attempt.clear)continue;
    best={id,distance:d};
  }
  if(!best)return false;
  void active.pilot.interact(best.id,dx,dz,action,stillAllowed).then(ok=>{ if(residenceOpenDraw?.id===active.id&&activePropsPilot===active){ if(ok)debugLog.record(action==="toss"?"physics-toss":"physics-push");else if(active.pilot.report().error)debugLog.record("physics-unavailable"); } });
  return true;
}
function clearResidenceDraw() {
  closeResidenceDoor();
  const draw=residenceDraw;
  if(!draw)return;
  draw.homeResidentPacket=undefined;
  residenceDraw=undefined;
  homeInteriorSurfaceMaterial?.setParameter("sdPartitionRelief",0);
  const owner=tileCache.get(draw.key);
  // If the old owner was evicted, it already disposed its children and charge.
  if(owner?.serial!==draw.serial)return;
  draw.entity.destroy();
  if(draw.road?.replacement.refCount===0)draw.road.replacement.destroy();
  const charge=draw.bytes+(draw.road?.bytes??0);
  owner.bytes=Math.max(0,owner.bytes-charge);
  cachedGeometryBytes=Math.max(0,cachedGeometryBytes-charge);
}

function holdOpenResidence(current:InspectionSession,point:{x:number;z:number}):boolean {
  const open=residenceOpenDraw,draw=residenceDraw;
  if(!open||!draw||open.frame!==current.frame||open.serial!==draw.serial)return false;
  const owner=tileCache.get(open.key);
  if(owner?.serial!==open.serial)return false;
  const p=draw.placement.fromWorld({...point,y:current.pose.feet.y});
  const [l,n,r,f]=draw.room;
  const within=p.acrossM>=l-.55&&p.acrossM<=r+.55&&p.inwardM>=n-2.55&&p.inwardM<=f+.55;
  return holdTemporaryDoor(open.debugOnly,debugMode.enabled,within,p.inwardM>=n-.60);
}

function syncResidenceDraw() {
  const pool=residencePrewarm,current=inspection,witness=lastResidencePrewarm,material=homeInteriorSurfaceMaterial;
  if(!current||!material||!inspectionAtLimit()||caveDraw?.open||pendingCaveDoor){
    clearResidenceDraw();
    return;
  }
  const point=inspectionViewPoint(current.frame,current.pose);
  if(holdOpenResidence(current,point))return;
  if(residenceOpenDraw)closeResidenceDoor();
  if(!witness){clearResidenceDraw();return;}
  const use=inspectionFocusKeys.map(key=>({key,owner:tileCache.get(key)})).flatMap(({key,owner})=>
    owner?.entity.enabled&&owner.workerSeed===WORLD_SEED ? (owner.residenceInteriorSources??[])
      .filter(source=>source.interiorId===witness.id&&residenceDoorMode(source)!=="denied"&&
        residencePrewarmCandidate(source,point.x,point.z).distanceSquaredM<INTERIOR_PREWARM_RADIUS_M**2)
      .map(source=>({key,owner,source})) : [])[0];
  if(!use||!pool.readyPlan(use.source.interiorId,use.source.recipeVersion)){
    clearResidenceDraw();
    return;
  }
  const {key,owner,source}=use;
  const intent={key,id:source.interiorId,serial:owner.serial,frame:current.frame};
  if(sameResidenceIntent(failedResidenceDraw?.intent,intent))return;
  const fail=(reason:string)=>{if(sameResidenceIntent(pendingResidenceDoor,intent))failedResidenceDraw={intent,reason};};
  if(residenceDraw?.key===key&&residenceDraw.serial===owner.serial&&residenceDraw.id===source.interiorId)return;
  clearResidenceDraw();
  if(!roomForResidencePrewarmProbe()||uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return;
  const now=performance.now();
  if(now<nextResidenceDrawAttempt)return;
  nextResidenceDrawAttempt=now+125;
  const ground=(inward:number)=>{
    const x=wrapX(source.entranceX-inward*source.sinYaw*source.unitsPerMetreX),
      z=source.entranceZ-inward*source.cosYaw*source.unitsPerMetreZ,
      v=current.frame.sourceToRender(x,z,0),
      native=current.world.ground(v.x*CANONICAL_METRES_PER_SOURCE_UNIT,v.z*CANONICAL_METRES_PER_SOURCE_UNIT,.035);
    return native?.walkable?native.heightM:undefined;
  };
  const outsideY=ground(-.20),insideY=ground(.20);
  if(outsideY===undefined||insideY===undefined){
    if(inspectionFocusKeys.length>=9&&inspectionFocusKeys.every(k=>{const t=tileCache.get(k);return !!t&&Boolean(inspectionDetail?.get(k,t.serial));}))fail("No supported residence threshold");
    return;
  }
  // Draw the room floor clear of the equal-depth terrain. Do not lift
  // native support, the exterior threshold, the ceiling or upper floors.
  const layoutFacts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,owner.tile)?{
    identity:source.ownerId&&simulation.residenceCameraAccess(source.ownerId,source).ok?
      simulation.residentIdentityByCode(source.ownerId):undefined,
    zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone,
  }:undefined;
  // The same current native detail-owner leaf will be installed by the
  // entrance hinge. Preflight its real open contact before admitting a plan.
  const nativeLeaf=owner.residenceDoorLeaves?.get(source.interiorId);
  const nativeExterior=nativeLeaf&&tileCache.get(key)===owner&&owner.serial===intent.serial&&owner.workerSeed===WORLD_SEED
    ?{tile:owner.tile,sourceId:source.interiorId,serial:owner.serial,geometry:nativeLeaf}:undefined;
  const packet=buildResidenceTileShell(owner.tile,WORLD_SEED,source,{outsideY,insideY},{groundFloorRenderLiftM:.035,preparePhysicsProps:true,layoutFacts,nativeExterior,requireNativeExterior:true});
  if(!packet){fail("Residence floor or shell is incompatible with the native threshold");return;}
  const bytes=estimateGeometryBytes({mesh:packet.mesh.geometry});
  const memory=terrainAdmissionEstimate();
  if(!streamingMemoryReservationFits(memory.cpuBytes,memory.gpuBytes,bytes,streamingBudget))return;
  const name="residenceInterior";
  material.setParameter("sdPartitionRelief",residencePartitionRelief(WORLD_SEED,owner.tile,source,packet)?1:0);
  const mesh=uploadGeometry(packet.mesh.geometry,owner.entity,name,material);
  const entity=owner.entity.findByName(name) as pc.Entity|null;
  if(!mesh||!entity?.render)return;
  // Use the existing sun/shadow pass; glass itself never casts an opaque shadow.
  entity.render.castShadows=Boolean(residenceFacadeWallOwnership(source));
  owner.bytes+=bytes;
  cachedGeometryBytes+=bytes;
  uploadsThisFrame++;
  maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
  residenceDraw={key,serial:owner.serial,id:source.interiorId,entity,bytes,themedPacket:packet,
    mesh,roomLeaves:packet.mesh.roomLeaves,geometry:packet.mesh.geometry,openedRooms:new Set(),hinges:new Map(),
    placement:packet.placement,room:packet.shell.floors[0].panels[0],plan:packet.shell,floorYM:packet.floor.floorY,physicsProps:packet.physicsProps,livedIn:packet.livedIn};
}

function sameCaveTarget(a:CaveTarget|undefined,b:CaveTarget|undefined){
  return Boolean(a&&b&&a.kind===b.kind&&a.key===b.key&&a.serial===b.serial&&a.frame===b.frame&&a.receipt===b.receipt);
}
function currentCaveDraw(frame:LocalRenderFrame|undefined) {
  const d=caveDraw,owner=d&&tileCache.get(d.target.key);
  if(!d||!frame||!owner?.entity.enabled||d.target.frame!==frame||owner.serial!==d.target.serial||owner.workerSeed!==WORLD_SEED)return;
  if(d.open&&(!d.shell?.enabled||!d.terrainCut||d.terrain.mesh!==d.terrainCut))return;
  return d;
}
/** Current frame's actual owner is checked by currentCaveDraw; only the
 * witnessed mine's entrance hall retains its outward surface roster. */
function currentMineLookout(){
  const view=inspection,draw=view&&currentCaveDraw(view.frame);
  if(!view||!draw?.mineLookout||deepSurfacePaused||
     !mineLookoutNearHall(draw.mineLookout,draw.open,draw.motion?.currentSide(),draw.packet.local(view.pose.feet)))return;
  return draw.mineLookout;
}
function currentMineLookoutUniforms(){
  const scope=currentMineLookout();
  if(!scope)return;
  return mineLookoutUniforms(scope,renderFrame,k=>{
    const tile=tileCache.get(k);
    return Boolean(tile?.tile.size===2&&tile.kind==="detail"&&tile.workerSeed===WORLD_SEED&&tile.entity.enabled&&
      tile.entity.findByName("terrain")?.enabled&&inspectionDetail?.get(k,tile.serial));
  });
}
function caveApproaches(session:InspectionSession) {
  const result:Array<{target:CaveTarget;candidate:NonNullable<ReturnType<typeof caveSurfaceApproach>>}>=[];
  if(!session.pose.grounded||!inspectionDetail)return result;
  const feet=session.pose.feet;
  const support=session.native.ground(feet.x,feet.z,.22);
  if(!support?.walkable||Math.abs(feet.y-support.heightM)>.08)return result;
  for(const key of inspectionFocusKeys){
    const owner=tileCache.get(key);
    if(!owner?.entity.enabled||!owner.caveSource||owner.workerSeed!==WORLD_SEED||
      !inspectionDetail.get(key,owner.serial))continue;
    const {data}=owner.caveSource;
    const mouths=[["cave",data.caveMouthReceipts],["mine",data.mineMouthReceipts],["sunken-stair",data.sunkenStairMouthReceipts]] as const;
    for(const [kind,receipts] of mouths)for(const receipt of receipts??[]){
      const target={kind,key,serial:owner.serial,frame:session.frame,receipt};
      if(sameCaveTarget(target,caveFailure))continue;
      const f=cavePortalFrame(receipt,session.frame);
      if(!f)continue;
      const p=f.local(feet.x,feet.z);
      if(!caveDryLipReady(receipt,f.project,session.native.portalSurfacePoint))continue;
      const candidate=caveSurfaceApproach(caveMouthFootprint(receipt),
        {...p,feetHeightM:feet.y,grounded:true,surfaceKey:key});
      if(candidate&&candidate.distanceSquaredM<INTERIOR_PREWARM_RADIUS_M**2)
        result.push({target,candidate:kind==="cave"?candidate:{...candidate,recipeVersion:kind==="mine"?MINE_ENTRY_VERSION:SUNKEN_STAIR_VERSION}});
    }
  }
  return result;
}
function reachableCaveDoor(session:InspectionSession,aimed:boolean){
  if(!session.pose.grounded||residenceOpenDraw||caveDraw?.open)return;
  const feet=session.pose.feet;
  let nearest:{distance:number;target:CaveTarget}|undefined;
  for(const {target} of caveApproaches(session)){
    const f=cavePortalFrame(target.receipt,session.frame);
    if(!f)continue;
    const p=f.local(feet.x,feet.z),distance=Math.hypot(p.acrossM,p.inwardM);
    if(p.inwardM>-.24||distance>1.9||Math.abs(p.acrossM)>target.receipt.widthM*.45||
      Math.abs(feet.y-target.receipt.thresholdHeightM)>.25||(nearest&&distance>=nearest.distance))continue;
    if(aimed){
      const ahead=f.local(feet.x+Math.sin(session.pose.yaw),feet.z-Math.cos(session.pose.yaw));
      const forward=ahead.inwardM-p.inwardM,t=forward>0?-p.inwardM/forward:Infinity;
      if(t>2.1||Math.abs(p.acrossM+t*(ahead.acrossM-p.acrossM))>target.receipt.widthM*.5||
        Math.abs(session.pose.pitch)>.80)continue;
    }
    const safe=f.project(0,-.56,feet.y-target.receipt.thresholdHeightM);
    if(session.native.clear(feet,safe,INSPECTION_BODY)!==true)continue;
    nearest={distance,target};
  }
  return nearest?.target;
}
function offerCaveDoor(aimed:boolean){
  const session=inspection;
  if(!session||residenceOpenDraw||pendingResidenceDoor||caveDraw?.open)return false;
  if(pendingCaveDoor?.frame===session.frame)return true;
  const target=reachableCaveDoor(session,aimed);
  if(!target)return false;
  pendingCaveDoor=target;
  return true;
}
function clearCaveDraw(){
  const d=caveDraw;
  caveDraw=undefined;
  pendingCaveDoor=undefined;
  if(!d)return;
  if(stairApertureDraw===d){
    stairApertureDraw=undefined;stairApertureRebase=-1;
    coarseTerrainMaterial?.setParameter("stairApertureOrigin",inactiveStairSkirt);
  }
  // This draw's dedicated coarse backdrop returns immediately to its stock
  // map/FPS two-sided state on owner retirement, even before the next frame.
  if(d.mineLookout&&coarseTerrainMaterial)coarseTerrainMaterial.cull=pc.CULLFACE_NONE;
  const owner=tileCache.get(d.target.key),current=owner?.serial===d.target.serial;
  if(d.open&&current){
    if(d.terrain.mesh===d.terrainCut)d.terrain.mesh=d.original;
    const original=owner?.caveSource?.data.structures.indices;
    if(original){d.structure.setIndices(original);d.structure.update(pc.PRIMITIVE_TRIANGLES,false);}
  }
  if(d.open){
    d.original.decRefCount();
    if(!current&&d.original.refCount===0)d.original.destroy();
  }
  d.shell?.destroy();
  if(d.terrainCut?.refCount===0)d.terrainCut.destroy();
  if(current&&owner){
    owner.bytes=Math.max(0,owner.bytes-d.bytes);
    cachedGeometryBytes=Math.max(0,cachedGeometryBytes-d.bytes);
  }
  selectionDirty=true;
}
function caveUploadBudget(bytes:number){
  const m=terrainAdmissionEstimate();
  return !document.hidden&&uploadsThisFrame<streamingBudget.maxUploadsPerFrame&&
    streamingMemoryReservationFits(m.cpuBytes,m.gpuBytes,bytes,streamingBudget);
}
function caveDidUpload(){
  uploadsThisFrame++;
  maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
}
function prepareRawMineMaterial(template:pc.StandardMaterial,owner:string){
  if(!rawMineSurfaceMaterial){
    rawMineSurfaceMaterial=template.clone();
    installRawMineSurfaceMaterial(rawMineSurfaceMaterial,owner);
    rawMineSurfaceMaterial.update();
  }
  rawMineSurfaceMaterial.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
  rawMineSurfaceMaterial.setParameter("mineStoneOrigin",rawMineOrigin);
  return rawMineSurfaceMaterial;
}
function ordinaryCaveMaterial(template:pc.StandardMaterial,owner:string,routeFixtures:boolean){
  let m=routeFixtures?ordinaryCaveRouteMaterial:ordinaryCaveRockMaterial;
  if(!m){
    m=template.clone();installNaturalCaveSurfaceMaterial(m,owner,routeFixtures);m.update();
    if(routeFixtures)ordinaryCaveRouteMaterial=m;else ordinaryCaveRockMaterial=m;
  }
  m.setParameter("naturalCavePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
  m.setParameter("mossStoneOrigin",ordinaryCaveOrigin);
  return m;
}
function syncSunkenSkirtPresentation(){
  const current=currentCaveDraw(inspection?.frame);
  if(current?.shell?.parent&&(ordinaryCaveRockMaterial||ordinaryCaveRouteMaterial||kerranCaveTorchMaterial)){
    const active=current.shell.render?.meshInstances[0]?.material;
    if(active&&(active===ordinaryCaveRockMaterial||active===ordinaryCaveRouteMaterial||active===kerranCaveTorchMaterial)){
      const p=current.shell.getPosition();
      if(ordinaryCaveOrigin[0]!==Math.fround(p.x)||ordinaryCaveOrigin[1]!==Math.fround(p.y)||ordinaryCaveOrigin[2]!==Math.fround(p.z)){
      ordinaryCaveOrigin.set([p.x,p.y,p.z]);ordinaryCaveRockMaterial?.setParameter("mossStoneOrigin",ordinaryCaveOrigin);ordinaryCaveRouteMaterial?.setParameter("mossStoneOrigin",ordinaryCaveOrigin);kerranCaveTorchMaterial?.setParameter("mossStoneOrigin",ordinaryCaveOrigin);
      }
    }
  }
  if(current?.shell?.parent&&mossCaveMaterial&&isMossVisualPilot(current.plan.interiorId,current.target.kind==="sunken-stair")){
    const p=current.shell.getPosition();
    if(mossStoneOrigin[0]!==Math.fround(p.x)||mossStoneOrigin[1]!==Math.fround(p.y)||mossStoneOrigin[2]!==Math.fround(p.z)){
      mossStoneOrigin.set([p.x,p.y,p.z]);
      mossCaveMaterial.setParameter("mossStoneOrigin",mossStoneOrigin);
    }
  }
  if(current?.shell?.parent&&rawMineSurfaceMaterial&&current.target.kind==="mine"&&
    current.shell.render?.meshInstances[0]?.material===rawMineSurfaceMaterial){
    const p=current.shell.getPosition();
    if(rawMineOrigin[0]!==Math.fround(p.x)||rawMineOrigin[1]!==Math.fround(p.y)||rawMineOrigin[2]!==Math.fround(p.z)){
      rawMineOrigin.set([p.x,p.y,p.z]);rawMineSurfaceMaterial.setParameter("mineStoneOrigin",rawMineOrigin);
    }
  }
  if(current?.shell?.parent&&shallowMineLanternMaterial&&current.themedSection.hasMineLanternMaterial){
    const p=current.shell.getPosition();
    if(mineStoneOrigin[0]!==Math.fround(p.x)||mineStoneOrigin[1]!==Math.fround(p.y)||mineStoneOrigin[2]!==Math.fround(p.z)){
      mineStoneOrigin.set([p.x,p.y,p.z]);shallowMineLanternMaterial.setParameter("mineStoneOrigin",mineStoneOrigin);
    }
  }
  if(current?.shell?.parent&&dungeonStoneMaterial&&current.target.kind==="sunken-stair"&&!isMossVisualPilot(current.plan.interiorId,true)){
    const p=current.shell.getPosition();
    if(dungeonStoneOrigin[0]!==Math.fround(p.x)||dungeonStoneOrigin[1]!==Math.fround(p.y)||dungeonStoneOrigin[2]!==Math.fround(p.z)){
      dungeonStoneOrigin.set([p.x,p.y,p.z]);dungeonStoneMaterial.setParameter("mineStoneOrigin",dungeonStoneOrigin);
    }
  }
  // An opened stair is visible from its own threshold, before signed entry
  // switches collision ownership. Hide this cave's below-ground skirt for
  // that small framed threshold too; never extend the rule to outdoor tops.
  const stairPose=current&&inspection?.pose.feet?current.packet.local(inspection.pose.feet):undefined;
  const atOpenedThreshold=stairPose&&stairPose.inwardM>=-1.95&&stairPose.inwardM<.25&&
    Math.abs(stairPose.acrossM)<=(current?.target.receipt.widthM??0)*.55;
  const active=current?.target.kind==="sunken-stair"&&current.open&&
    (current.motion?.currentSide()==="underground"||atOpenedThreshold)?current:undefined;
  const revision=renderFrame.stats.rebases;
  // The fine mesh and contact were replaced atomically by currentCaveDraw.
  // Background tiles do not own contact but are retained in desktop FPS and
  // can paint over that actual hole. Clip them only while the exact stair
  // owner is open, including its valid exterior approach.
  const stairAperture=current?.target.kind==="sunken-stair"&&current.open?current:undefined;
  // The two certified openings share the background-only signed rect writer.
  // Mine visibility is admitted only with the current local native fine ring;
  // withdrawal of that proof clears the mask even without a camera rebase.
  const mineCut=currentMineLookoutUniforms();
  // The exact committed shallow mine can sit below a coarse interpolated
  // hillside. It is two-sided elsewhere because map coverage must remain
  // complete, but a back-facing terrain triangle is never an exterior sky.
  // Keep all true front-facing landscape and all depth-tested fine/medium
  // terrain, shells and contacts. The same pinned native proof and hall
  // admission that authorizes the signed cut also authorize this cull.
  if(coarseTerrainMaterial)coarseTerrainMaterial.cull=mineCut?pc.CULLFACE_BACK:pc.CULLFACE_NONE;
  const aperture=mineCut?current:stairAperture;
  if(coarseTerrainMaterial&&(aperture!==stairApertureDraw||(aperture&&revision!==stairApertureRebase))){
    stairApertureDraw=aperture;stairApertureRebase=revision;
    const cut=mineCut??(stairAperture&&sunkenApertureUniforms(stairAperture.target.receipt,stairAperture.plan,renderFrame,stairAperture.packet.opening));
    coarseTerrainMaterial.setParameter("stairApertureOrigin",cut?.origin??inactiveStairSkirt);
    if(cut){coarseTerrainMaterial.setParameter("stairApertureInverse",cut.inverse);coarseTerrainMaterial.setParameter("stairApertureBounds",cut.bounds);}
  }
  if(active===stairSkirtDraw&&(!active||revision===stairSkirtRebase))return;
  stairSkirtDraw=active;stairSkirtRebase=revision;
  const u=active&&sunkenSkirtUniforms(active.target.receipt,active.plan,renderFrame);
  for(const material of [terrainMaterial,forestTerrainMaterial,midForestTerrainMaterial,coarseTerrainMaterial]){
    if(!material)continue;
    material.setParameter("stairSkirtOrigin",u?.origin??inactiveStairSkirt);
    if(u){material.setParameter("stairSkirtInverse",u.inverse);material.setParameter("stairSkirtBounds",u.box);}
  }
}
function syncCaveDoor(){
  const view=inspection,existing=caveDraw,pending=pendingCaveDoor,material=residenceInteriorMaterial;
  if(!view||!material||!inspectionAtLimit()){
    if(existing||pending)clearCaveDraw();
    return;
  }
  if(existing?.open){
    const d=currentCaveDraw(view.frame);
    if(!d){clearCaveDraw();return;}
    const p=d.packet.local(view.pose.feet);
    if(d.motion?.currentSide()!=="underground"){
      if(p.inwardM < -2.15 || Math.abs(p.acrossM)>d.target.receipt.widthM*.5+.45)clearCaveDraw();
      return;
    }
    if(performance.now()<nextCaveSectionCheck)return;
    nextCaveSectionCheck=performance.now()+180;
    let sectionId:string,selected:readonly string[],retryExtension=false,nativeMineOwner:string|undefined;
    if(d.target.kind==="mine"){
      // The installed grid (not Euclidean room proximity) identifies which
      // section actually owns this floor. The three-link lookahead was
      // committed before the entry opened; moving one room preloads the
      // next window while both contact and visible geometry remain intact.
      const native=d.themedSection.localGround(p.acrossM,p.inwardM,d.target.receipt.interiorId);
      if(!native)return;
      const expanded=d.themedSection.extensionIds.includes(native.owner);
      if(!expanded&&!d.themedSection.loadedSectionIds.includes(native.owner))return;
      nativeMineOwner=native.owner;
      const work=d.plan.rooms.find(r=>r.id.endsWith("/MINE/WORK"));
      sectionId=expanded?work?.id??"":native.owner;
      selected=streamedMineSections(d.plan,sectionId);
      const count=d.themedSection.extensionIds.length;
      retryExtension=Boolean(work&&sectionId===work.id&&count<2&&selected.length+count+1<=7&&performance.now()>=nextMineExtensionProbe);
      if(sectionId===d.currentSection&&!retryExtension)return;
      if(retryExtension)nextMineExtensionProbe=performance.now()+2500;
    }else{
      const neighbours=new Set(nearbyCaveSections(d.plan,d.currentSection));
      const order=d.plan.rooms.filter(r=>neighbours.has(r.id)).map(r=>({id:r.id,dist:Math.hypot(p.acrossM-r.point[0],p.inwardM-r.point[1])}))
        .sort((a,b)=>a.dist-b.dist||compareText(a.id,b.id));
      const nearest=order[0],current=order.find(x=>x.id===d.currentSection);
      if(!nearest||!current||nearest.id===d.currentSection||nearest.dist+.60>=current.dist)return;
      sectionId=nearest.id;
      selected=nearbyCaveSections(d.plan,sectionId);
    }
    if(!selected.includes(sectionId))return;
    const signature=[...selected].sort().join("|");
    if(signature===d.sectionSignature&&!retryExtension){d.currentSection=sectionId;return;}
    // Don't rebuild a packet when even a free upload cannot be admitted.
    // The old frontier remains a real physical blocker if the budget stalls.
    if(!caveUploadBudget(0))return;
    const next=d.packet.section(selected);
    if(!next||(retryExtension&&signature===d.sectionSignature&&next.extensionIds.length<=d.themedSection.extensionIds.length)||next.loadedSectionKey!==signature||
       !next.contact.ground(view.pose.feet.x,view.pose.feet.z,d.target.receipt.interiorId,view.pose.feet.y+.03))return;
    if(d.target.kind==="mine"&&(next.localGround(p.acrossM,p.inwardM,d.target.receipt.interiorId)?.owner!==nativeMineOwner||
       !mineStreamFootprintReady(view.pose.feet,INSPECTION_BODY.radiusM,
         (x,z,reach)=>next.contact.ground(x,z,d.target.receipt.interiorId,reach))))return;
    const instance=d.shell?.render?.meshInstances[0],owner=tileCache.get(d.target.key),old=d.mesh;
    if(!instance||!owner||!old)return;
    const fixtureRender=d.target.kind==="cave"?d.packet.renderRouteLights(next):undefined;
    const bytes=estimateGeometryBytes({mesh:fixtureRender?.geometry??next.geometry});
    if(!caveUploadBudget(bytes))return;
    // The same existing baked material decodes native expansion fixtures in
    // every actual seed; no new shader, light or texture resource per mine.
    let mineMaterial:pc.StandardMaterial|undefined;
    const rawMineGeometry=d.target.kind==="mine"?rawMineRenderGeometry(next):undefined;
    if(d.target.kind==="mine"&&next.hasMineLanternMaterial){
      if(!shallowMineLanternMaterial){
        const baked=material.clone();installMineSurfaceMaterial(baked,d.plan.interiorId);baked.update();shallowMineLanternMaterial=baked;
      }
      shallowMineLanternMaterial.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(d.plan.interiorId)));
      mineMaterial=shallowMineLanternMaterial;
    }else if(d.target.kind==="mine"){
      mineMaterial=rawMineGeometry?prepareRawMineMaterial(material,d.plan.interiorId):material;
    }
    const caveMaterial=plainNaturalCaveSurface(d.target.kind,next)?ordinaryCaveMaterial(material,d.plan.interiorId,Boolean(fixtureRender)):undefined;
    const replacement=makeGeometryMesh(rawMineGeometry??fixtureRender?.geometry??next.geometry);
    if(!replacement)return;
    const delta=bytes-d.sectionBytes;
    // All preconditions are checked above. The single instance mesh and the
    // matching physical/owner roster become current in the same JS turn.
    instance.mesh=replacement;if(mineMaterial??caveMaterial)instance.material=mineMaterial??caveMaterial!;
    d.routeFixtureDraw=Boolean(fixtureRender);
    d.bytes+=delta;owner.bytes+=delta;cachedGeometryBytes+=delta;
    d.sectionBytes=bytes;d.mesh=replacement;d.contact=next.contact;d.themedSection=next;
    d.currentSection=sectionId;d.sectionSignature=signature;
    if(old.refCount===0)old.destroy();
    caveDidUpload();
    return;
  }
  if(!pending)return;
  if(!sameCaveTarget(pending,reachableCaveDoor(view,false))){
    if(existing)clearCaveDraw();else pendingCaveDoor=undefined;
    return;
  }
  const owner=tileCache.get(pending.key),source=owner?.caveSource;
  if(!owner||!source||owner.serial!==pending.serial||!owner.entity.enabled)return;
  const fail=()=>{
    caveFailure=pending;
    clearCaveDraw();
    const doorway=pending.kind==="sunken-stair"?"stairway":pending.kind;
    showInspectionHint(`This ${doorway} does not have a clear entrance.`);
  };
  let d=existing;
  if(!d){
    if(performance.now()<nextCavePacketAttempt)return;
    nextCavePacketAttempt=performance.now()+150;
    const foot=caveMouthFootprint(pending.receipt);
    const recipe=pending.kind==="mine"?MINE_ENTRY_VERSION:
      pending.kind==="sunken-stair"?SUNKEN_STAIR_VERSION:planCaveInterior(WORLD_SEED,foot)?.recipeVersion;
    const readyPlan=recipe&&residencePrewarm.readyPlan(foot.interiorId,recipe);
    if(!readyPlan||!roomForResidencePrewarmProbe())return;
    const mine= pending.kind==="mine"&&"mine" in readyPlan?readyPlan.mine:undefined;
    const stair=pending.kind==="sunken-stair"&&"stair" in readyPlan?readyPlan.stair:undefined;
    const plan=mine?.shell??stair??(pending.kind==="cave"&&"cave" in readyPlan?readyPlan.cave:undefined);
    if(!plan)return;
    if(!caveUploadBudget(source.bytes*2))return;
    // The first expansion is admitted only once real current native terrain
    // indices above all its cells agree. Preserve the original closed WORK
    // face while data is unavailable; retry when the ordinary viewer reaches WORK.
    const mineRoofFrames=new Map<string,LocalRenderFrame>();
    const nativeRoof=(x:number,z:number)=>{
      const tile=inspectionTile(x,z),row=tile&&tileCache.get(tile.key);
      if(!tile||!row?.entity.enabled||row.kind!=="detail"||row.workerSeed!==WORLD_SEED||!row.entity.findByName("terrain")?.enabled)return;
      const index=inspectionDetail?.get(tile.key,row.serial);if(!index)return;
      let f=mineRoofFrames.get(tile.key);if(!f){f=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);mineRoofFrames.set(tile.key,f);}
      const r=f.sourceToRender(x,z);
      const h=index.support(r.x*CANONICAL_METRES_PER_SOURCE_UNIT,r.z*CANONICAL_METRES_PER_SOURCE_UNIT);
      return h?{tileKey:tile.key,serial:row.serial,heightM:h.heightM}:undefined;
    };
    const packet=prepareCaveMouthPacket(owner.tile,source.data,source.topVertices,pending.receipt,plan,view.frame,
      pending.kind,mine?(_plan,ids)=>{
        const admission=ids.includes(mine.workChamber)&&ids.length+1<=7?prepareReciprocalMineExtension(WORLD_SEED,pending.receipt,nativeRoof,ids.length+2<=7):undefined;
        return buildMineShell(mine,ids,admission);
      }:stair?buildSunkenStairShell:undefined,WORLD_SEED);
    const terrain=(owner.entity.findByName("terrain") as pc.Entity|null)?.render?.meshInstances[0],
      structure=(owner.entity.findByName("structures") as pc.Entity|null)?.render?.meshInstances[0]?.mesh;
    if(!packet||!terrain?.mesh||!structure){fail();return;}
    if(!caveUploadBudget(packet.indexBytes))return;
    const lookout=pending.kind==="mine"?prepareMineLookoutScope(pending.receipt,plan,owner.tile):undefined;
    d=caveDraw={target:pending,plan,packet,terrain,original:terrain.mesh,structure,open:false,
      bytes:packet.indexBytes,contact:packet.first.contact,themedSection:packet.first,sectionBytes:0,currentSection:plan.entranceId,
      sectionSignature:[...packet.initial].sort().join("|"),surfaceEntranceEndM:undergroundEntranceEnd(plan),mineLookout:lookout};
    owner.bytes+=d.bytes;cachedGeometryBytes+=d.bytes;
  }
  if(!d.terrainCut){
    const bytes=estimateGeometryBytes({terrain:d.packet.terrain});
    if(!caveUploadBudget(bytes))return;
    const cut=makeGeometryMesh(d.packet.terrain);
    if(!cut){fail();return;}
    d.terrainCut=cut;d.bytes+=bytes;owner.bytes+=bytes;cachedGeometryBytes+=bytes;
    caveDidUpload();return;
  }
  if(!d.shell){
    const fixtureRender=pending.kind==="cave"?d.packet.renderRouteLights(d.packet.first):undefined;
    const bytes=estimateGeometryBytes({mesh:fixtureRender?.geometry??d.packet.first.geometry});
    if(!caveUploadBudget(bytes))return;
    const rawMineGeometry=pending.kind==="mine"?rawMineRenderGeometry(d.packet.first):undefined;
    let caveMaterial=pending.kind==="sunken-stair"&&isMossVisualPilot(d.plan.interiorId,true)?mossCaveMaterial??material:material;
    if(pending.kind==="sunken-stair"&&!isMossVisualPilot(d.plan.interiorId,true)){
      // Reuse the existing deterministic stone-only diffuse/normal shader;
      // no texture bytes, new shader code, extra mesh or runtime light.
      if(!dungeonStoneMaterial){dungeonStoneMaterial=material.clone();installMineSurfaceMaterial(dungeonStoneMaterial,d.plan.interiorId);
        dungeonStoneMaterial.name="Seeded dungeon masonry";dungeonStoneMaterial.update();}
      dungeonStoneMaterial.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(d.plan.interiorId)));
      dungeonStoneMaterial.setParameter("mineStoneOrigin",dungeonStoneOrigin);
      caveMaterial=dungeonStoneMaterial;
    }else if(d.packet.first.hasMineLanternMaterial){
      if(!shallowMineLanternMaterial){
        if(!residenceInteriorMaterial){fail();return;}
        const baked=residenceInteriorMaterial.clone();installMineSurfaceMaterial(baked,d.plan.interiorId);baked.update();
        shallowMineLanternMaterial=baked;
      }
      shallowMineLanternMaterial.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(d.plan.interiorId)));
      caveMaterial=shallowMineLanternMaterial;
    }else if(rawMineGeometry){
      caveMaterial=prepareRawMineMaterial(material,d.plan.interiorId);
    }else if(d.packet.first.hasBakedTorchMaterial){
      // This stock template is created only for the exact admitted pilot.
      // Vertex alpha keeps the existing emission. The procedural material
      // recognizes exact native rock RGB, leaving torch fixtures and lamps unchanged.
      if(!kerranCaveTorchMaterial){
        const baked=material.clone();
        baked.name="Kerran stock cave torch bake";
        baked.emissive.set(1,.54,.23);
        baked.emissiveVertexColor=true;
        baked.emissiveVertexColorChannel="aaa";
        installKerranBakedCaveSurfaceMaterial(baked,d.plan.interiorId);
        baked.setParameter("mossStoneOrigin",ordinaryCaveOrigin);
        baked.update();
        kerranCaveTorchMaterial=baked;
      }
      caveMaterial=kerranCaveTorchMaterial;
    }else if(plainNaturalCaveSurface(pending.kind,d.packet.first)){
      caveMaterial=ordinaryCaveMaterial(material,d.plan.interiorId,Boolean(fixtureRender));
    }
    const mesh=uploadGeometry(rawMineGeometry??fixtureRender?.geometry??d.packet.first.geometry,owner.entity,"caveInterior",caveMaterial);
    const shell=owner.entity.findByName("caveInterior") as pc.Entity|null;
    if(!mesh||!shell?.render){if(shell)shell.destroy();fail();return;}
    shell.enabled=false;shell.render.castShadows=false;
    d.shell=shell;d.mesh=mesh;d.routeFixtureDraw=Boolean(fixtureRender);d.sectionBytes=bytes;d.bytes+=bytes;owner.bytes+=bytes;cachedGeometryBytes+=bytes;
    caveDidUpload();return;
  }
  if(!caveUploadBudget(0)||d.terrain.mesh!==d.original||
    !inspectionDetail?.get(pending.key,pending.serial))return;
  const staged=d;
  d.motion=cavePhysicalMovement(view.native,{
    mouth:caveMouthFootprint(pending.receipt),local:d.packet.local,
    readiness:()=>{
      if(currentCaveDraw(view.frame)!==staged||!staged.open)return;
      return {interiorId:pending.receipt.interiorId,leafOpen:true,ownerSerial:pending.serial,displaySerial:pending.serial,
        collisionSerial:pending.serial,outsideSupportKey:pending.key,readyEntryAndExit:true};
    },
    nativeSurfacePoint:view.native.portalSurfacePoint,contact:()=>currentCaveDraw(view.frame)===staged?staged.contact:undefined,
  });
  d.original.incRefCount();
  d.terrain.mesh=d.terrainCut;
  d.structure.setIndices(d.packet.structures.indices);
  d.structure.update(pc.PRIMITIVE_TRIANGLES,false);
  d.shell.enabled=true;
  d.open=true;
  pendingCaveDoor=undefined;
  selectionDirty=true;
  caveDidUpload();
}

function probeResidencePrewarm() {
  const pool = residencePrewarm, current = inspection;
  if (!current || !inspectionAtLimit() || !current.pose.grounded) return;
  const point = inspectionViewPoint(current.frame,current.pose);
  if(holdOpenResidence(current,point)||caveDraw?.open)return;
  if (!roomForResidencePrewarmProbe()) return;
  const now = performance.now();
  if (now < nextResidencePrewarmProbe) return;
  nextResidencePrewarmProbe = now + 125;
  const { feet } = current.pose;
  const support = current.world.ground(feet.x, feet.z, .22);
  if (!support?.walkable || Math.abs(feet.y - support.heightM) > .08) return;
  const nearby = new Map<string, { tile:Tile; source: ResidenceInteriorSource; candidate: ReturnType<typeof residencePrewarmCandidate> }>();
  for (const key of inspectionFocusKeys) {
    const row = tileCache.get(key);
    if (!row?.entity.enabled || row.workerSeed !== WORLD_SEED) continue;
    for (const source of row.residenceInteriorSources ?? []) {
      if ((pendingResidenceDoor&&pendingResidenceDoor.id!==source.interiorId)||nearby.has(source.interiorId)||residenceDoorMode(source)==="denied") continue;
      const candidate = residencePrewarmCandidate(source, point.x, point.z);
      if (candidate.distanceSquaredM < INTERIOR_PREWARM_RADIUS_M ** 2)
        nearby.set(source.interiorId, { tile:row.tile,source, candidate });
    }
  }
  const caves=caveApproaches(current);
  if(!nearby.size&&!caves.length)return;
  const candidates=[...nearby.values()].map(record=>record.candidate).filter(()=>!pendingCaveDoor);
  const caveCandidates=caves.filter(x=>!pendingResidenceDoor&&(!pendingCaveDoor||sameCaveTarget(x.target,pendingCaveDoor)));
  pool.setCampaign(WORLD_SEED);
  void pool.request("ground-fps",[...candidates,...caveCandidates.map(x=>x.candidate)],
    roomForResidencePrewarmProbe,
    identity=>{
      const cave=caveCandidates.find(x=>x.candidate.interiorId===identity.interiorId);
      if(cave){
        const mouth=caveMouthFootprint(cave.target.receipt);
        if(cave.target.kind==="mine"){
          const mine=planMineInterior(identity.campaignSeed,mouth);
          if(!mine)throw new Error("Invalid mine interior plan");
          return {mine};
        }
        if(cave.target.kind==="sunken-stair"){
          if(!cave.target.receipt.dungeonArchetype)throw new Error("Missing native dungeon archetype");
          const stair=planSunkenStairInterior(identity.campaignSeed,{interiorId:mouth.interiorId,ownerKey:mouth.outsideSurfaceKey,
            recipeVersion:SUNKEN_STAIR_VERSION,archetype:cave.target.receipt.dungeonArchetype});
          if(!stair)throw new Error("Invalid Sunken Stair interior plan");
          return {stair};
        }
        const plan=planCaveInterior(identity.campaignSeed,mouth);
        if(!plan)throw new Error("Invalid cave interior plan");
        return {cave:plan};
      }
      const record=nearby.get(identity.interiorId);
      const plan = record && buildResidenceEntryPlan(identity.campaignSeed, record.source);
      if (!record || !plan) throw new Error("No compatible residence entry plan");
      const shell=planResidencePrewarmShell(record.tile,identity.campaignSeed,record.source,plan);
      if(!shell)throw new Error("Canonical residence lacks room for a usable shell");
      lastResidencePrewarm = { id: identity.interiorId, distanceSquaredM: record.candidate.distanceSquaredM, storeys:shell.storeys, stairs:shell.stairs.length };
      residencePrewarmCompleted++;
      return {...plan,shell};
    });
}

function processStreaming(material: pc.StandardMaterial,uploadStarted=performance.now()) {
  dispatchResidentQuery();
  if (selectionDirty) refreshSelection();
  // Move finished tiles to the GPU until this frame's upload time (or count) budget is used.
  // Generation itself runs in the worker pool.
  const relevant = (key: string) => key === tileAt(0,0,0).key || coverageTiles.some(tile=>coverageKey(tile)===key) || wanted.some(tile=>tile.key===key) || activeKeys.includes(key) || Boolean(lodTransition?.oldKeys.includes(key));
  for (;;) {
  if (captureStreamingQuiesced) break;
  if (uploadsThisFrame >= streamingBudget.maxUploadsPerFrame || (uploadsThisFrame > 0 && performance.now() - uploadStarted > UPLOAD_FRAME_BUDGET_MS)) break;
  let next = uploads.shift();
  while(next && next.kind === "coverage" && !relevant(next.jobKey)) {
    pending.delete(next.jobKey);
    discardedPresentationJobs++;
    next=uploads.shift();
  }
  if (!next) break;
  {
    const uploadJobStarted = performance.now();
    const woodland = next.kind==="detail" && next.workerSeed===WORLD_SEED && next.data.nature && foliageCardMaterial
      ? buildNearWoodlandMapGeometry(next.tile,next.data.nature) : undefined;
    const renderData = woodland ? {...next.data,nature:woodland} : next.data;
    const candidateRoad=next.kind==="detail"&&next.tile.size===2&&next.workerSeed===WORLD_SEED&&
      next.data.residenceInteriorSources?.length&&next.data.inspectionGroundOverlays?.length
      ?{geometry:renderData.structures,ranges:next.data.inspectionGroundOverlays}:undefined;
    const roadCharge=candidateRoad?estimateGeometryBytes({mesh:candidateRoad.geometry}):0;
    const roadSource=roadCharge<=2*1024*1024?candidateRoad:undefined;
    const residenceDoorLeaves=next.kind==="detail"&&next.tile.size===2&&next.workerSeed===WORLD_SEED&&inspectionDetail
      ?new Map((next.data.residenceInteriorSources??[]).flatMap(source=>{
        const leaf=source.closedLeafDetailRange&&retainResidenceLeaf(renderData.detail,source.closedLeafDetailRange);
        return leaf?[[source.interiorId,leaf] as const]:[];
      })):undefined;
    const leafCharge=[...residenceDoorLeaves?.values()??[]].reduce((n,g)=>n+estimateGeometryBytes({mesh:g}),0);
    const bytes = estimateGeometryBytes(renderData)+(roadSource?roadCharge:0)+leafCharge;
    const entity = new pc.Entity(next.tile.key),
      meshes: pc.Mesh[] = [];
    let streetlampPools:CachedTile["streetlampPools"];
    for (const [name, g] of Object.entries(renderData)) {
      if (!isGeometryLayer(g)) continue;
      const mesh = uploadGeometry(g, entity, name, name === "terrain" ?
        (next.kind === "coverage" || next.tile.level === 0 ? coarseTerrainMaterial! : g.forestCoarseTint ? (next.tile.size === 512 ? midForestTerrainMaterial! : forestTerrainMaterial!) : terrainMaterial!) : name === "nightGlow" ? nightGlowMaterial! : name === "lampPools" ? lampPoolMaterial! : name === "residenceGlass" ? residenceGlassMaterial! : name === "nature" && woodland ? woodlandCardMaterial! : ((name==="fpsDistantCanopy" || name==="fpsMidNature" || name==="fpsRoadsideTrees") && g.uvs) ? foliageCardMaterial! : g.leafSway && foliageMaterial ? foliageMaterial : material, next.kind === "coverage");
      if (mesh){
        meshes.push(mesh);
        if(name==="lampPools"&&next.data.streetlampPools?.length)
          streetlampPools={geometry:g.indices,mesh,anchors:next.data.streetlampPools,localKey:"",instance:(entity.findByName("lampPools") as pc.Entity|null)?.render?.meshInstances[0]};
      }
    }
    entity.enabled = false;
    applyTileRenderTransform(next.tile, entity);
    flatRoot.addChild(entity);
    // Per-building window glow: one merged additive mesh per tile, rebuilt only
    // when Simulation-reported occupancy changes. Empty homes stay dark.
    const glowBuildings = (next.data as TileGeometry).nightGlowByBuilding;
    if (glowBuildings?.length) {
      const glowEntity = new pc.Entity("nightGlowHomes");
      glowEntity.addComponent("render", {
        meshInstances: [],
        layers: [pc.LAYERID_WORLD],
        castShadows: false,
        receiveShadows: false,
      });
      glowEntity.enabled = false;
      entity.addChild(glowEntity);
      buildingGlowTiles.set(next.jobKey, {
        buildings: glowBuildings, entity: glowEntity, meshBytes: 0,
      });
      // Reloading the same tile key still needs its new entity's first mesh.
      // Existing tiles retain their own signatures and avoid re-uploading.
      buildingGlowKey = "";
    }
    const uploadSerial=++meshGroupUploads;
    const ground=next.data.terrain;
    const billboardInput=next.kind==="detail"&&next.tile.size===2?
      {tile:next.tile,serial:uploadSerial,terrain:{positions:ground.positions,indices:ground.indices,colors:ground.colors}}:undefined;
    const inspectionSource=inspectionDetail&&next.kind==="detail"&&next.tile.size===2&&next.workerSeed===WORLD_SEED
      ? captureInspectionTileSource(next.natural?.replaced===true?(next.natural.surfaceVertices??0):0,next.data,next.tile.key)
      : undefined;
    const caveSource=inspectionSource&&(next.data.caveMouthReceipts?.length||next.data.mineMouthReceipts?.length||next.data.sunkenStairMouthReceipts?.length)?
      {data:next.data,topVertices:next.natural?.replaced===true?(next.natural.surfaceVertices??0):0,
        bytes:estimateGeometryBytes(next.data)}:undefined;
    const frontageDressing=next.kind==="detail"&&next.workerSeed===WORLD_SEED?next.data.frontageDressing?.flatMap(row=>{
      const bound={...row,serial:uploadSerial};
      return residenceFrontageCurrent(bound,{tile:next.tile,workerSeed:WORLD_SEED,serial:uploadSerial})?[bound]:[];
    }):undefined;
    const previousTile=tileCache.get(next.jobKey);
    inspectionCachedSourceBytes+=(inspectionSource?.charge??0)+(caveSource?.bytes??0)-
      (previousTile?.inspectionSource?.charge??0)-(previousTile?.caveSource?.bytes??0);
    tileCache.set(next.jobKey, {
      kind: next.kind,
      tile: next.tile,
      entity,
      meshes,
      used: revision,
      bytes,
      serial: uploadSerial,
      billboardInput,inspectionSource,caveSource,
      inspectionBorderTower:inspectionSource?next.data.inspectionBorderTower:undefined,
      inspectionBorderGate:inspectionSource?next.data.inspectionBorderGate:undefined,
      chimneyMouths: next.data.chimneyMouths,streetlampPools,
      fieldCropFields: next.data.fieldCropFields,
      marketDressing: next.data.marketDressing,poiDressing:next.data.poiDressing,streetDressing:next.data.streetDressing,civicDressing:next.data.civicDressing,cafeDressing:next.data.cafeDressing,frontageDressing,orchardWorkArea:next.kind==="detail"&&next.workerSeed===WORLD_SEED?next.data.orchardWorkArea:undefined,
      ...(next.workerSeed === WORLD_SEED && next.kind === "detail" && next.tile.size === 2
        && next.data.residenceInteriorSources?.length ? { residenceInteriorSources: next.data.residenceInteriorSources } : {}),
      ...(next.data.residenceInteriorSources?.length ? {residenceDoorDetail:next.data.detail.indices} : {}),residenceDoorLeaves,
      residenceRoadSource:roadSource,workerSeed:next.workerSeed,
      nativeAdaptive:next.natural?.replaced===true,
    });
    if(inspectionSource)inspectionDetail?.retainCaptured(next.jobKey,uploadSerial,inspectionSource,inspectionProtectedTiles);
    cachedGeometryBytes += bytes;
    uploadsThisFrame++;
    maxUploadsPerFrame = Math.max(maxUploadsPerFrame, uploadsThisFrame);
    if (next.kind === "detail" && next.tile.size <= 512) {
      detailedMaxHorizontalM = Math.max(
        detailedMaxHorizontalM,
        next.precision.maxHorizontalM,
      );
      detailedMaxFloat32ErrorM = Math.max(
        detailedMaxFloat32ErrorM,
        next.precision.maxFloat32ErrorM,
      );
    }
    pending.delete(next.jobKey);
    uploadSamples.record(performance.now() - uploadJobStarted);
  }
  }
  const root = tileAt(0,0,0), cachedKeys = tileCache;
  const complete = wanted.length>0 && wanted.every(tile=>cachedKeys.has(tile.key));
  const coarseKeys = coverageTiles.map(coverageKey);
  const retainCoverage = Boolean(inspection&&!inspection.touch);
  const coarseReady = coarseKeys.length>0 && coarseKeys.every(key=>cachedKeys.has(key));
  const fineUnion = new Set([...activeKeys,...(lodTransition?.oldKeys||[])]);
  const backgroundKeys = visibleCoverageKeys(coarseKeys,cachedKeys,fineUnion.size,streamingBudget.activePatches);
  coverageComplete = (!retainCoverage && complete) || (coarseReady && backgroundKeys.length===coarseKeys.length);
  if (coverageComplete && coverageDurationMs===0) coverageDurationMs=performance.now()-coverageStartedAt;
  if (!lodTransition) {
    const bounds = new Map(wanted.map(tile=>[tile.key,tile]));
    for(const key of activeKeys){const record=tileCache.get(key);if(record)bounds.set(key,record.tile);}
    const overlaps = (a:string,b:string) => {
      const p=bounds.get(a),q=bounds.get(b);
      if(!p||!q)return true;
      return Math.abs(wrapX((p.minX+p.size/2)-(q.minX+q.size/2)))<(p.size+q.size)/2-1e-7 &&
        Math.abs((p.minZ+p.size/2)-(q.minZ+q.size/2))<(p.size+q.size)/2-1e-7;
    };
    const nextKeys = progressiveDetailKeys(wanted.map(tile=>tile.key),cachedKeys,activeKeys,coverageComplete,overlaps,Math.floor(streamingBudget.activePatches/2));
    if(nextKeys.length!==activeKeys.length || nextKeys.some(key=>!activeKeys.includes(key))){
      if(ready){
        const started=performance.now();
        lodTransition={oldKeys:[...activeKeys],newKeys:nextKeys,started};
        if(tileLayerVisible("fpsDistantCanopy")){
          const old=new Set(activeKeys),next=new Set(nextKeys);
          const retiring=[...old].filter(key=>!next.has(key)&&
            tileCache.get(key)?.entity.findByName("fpsDistantCanopy")?.enabled);
          if(retiring.length)for(const key of nextKeys){
            const tile=tileCache.get(key)?.tile;
            if(!old.has(key)&&tile&&tile.size<=8&&retiring.some(parent=>overlaps(parent,key)))
              fpsForestPromotions.set(key,started);
          }
        }
      }
      activeKeys=nextKeys;
    }
  }
  const enabledFine = new Set([...activeKeys,...(lodTransition?.oldKeys||[])]);
  const background = new Set(visibleCoverageKeys(coarseKeys,cachedKeys,enabledFine.size,streamingBudget.activePatches));
  for(const [key,record] of tileCache){
    if(record.kind==='coverage')record.entity.enabled=(retainCoverage || !complete || Boolean(lodTransition)) && background.has(key);
    else if(key===root.key)record.entity.enabled=emergencyTerrainRootVisible(complete,Boolean(inspection));
    else record.entity.enabled=enabledFine.has(key);
    if(record.entity.enabled) {
      record.used=revision;
      const supplemental = record.entity.findByName("fpsDistantHomes");
      if (supplemental) supplemental.enabled = tileLayerVisible("fpsDistantHomes");
    }
  }
  if (coverageComplete && firstCoherentTerrainSinceWorkersMs === null)
    firstCoherentTerrainSinceWorkersMs = performance.now() - workerStartedAt;
  if (coverageComplete && !ready) {
    ready = true;
    // Make coherent terrain interactive immediately, but the loading overlay stays
    // up until the world is genuinely ready: required detail AND the first
    // authoritative resident facts. It used to fade out here, which showed a town
    // with nobody in it for about seven measured seconds. The dismissal moved to
    // the initialWorldReady block below. Elapsed time never substitutes for
    // a required local resident answer; actual worker failures use fail().
    // The first rendered resident is player-facing state, not optional scenery.
    // At the exact frame coarse terrain becomes usable, reserve an idle worker
    // for the authoritative snapshot BEFORE filling it with detail/prefetch.
    // Otherwise a cold close-up can wait for entire mesh generation batches.
    const mode = residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready);
    if (mode.inspect) {
      const request = residentRequestForView(simulation.tick, residentQueryLimitForView(mode.actors), mode.actors);
      if (request) {
        offerResidentQuery(request);
      }
      dispatchResidentQuery();
    }
  }
  {
    // Fill up to the shared cap with urgent on-screen work (skipping already-built tiles).
    // Optional prefetch must reserve one idle worker and one slot for a new focus/inspect.
    const cachedOrPending={has:(key:string)=>cachedKeys.has(key)||pending.has(key)};
    while(!captureStreamingQuiesced && idleWorkers.length && generationReadyInUse()<generationLimit()){
      const before=inFlight, job=nextForegroundTerrainJob(root,wanted,coverageTiles,cachedOrPending,retainCoverage);
      if(job)request(job.tile,job.kind);
      else {
        if (ready && !lodTransition &&
          canPrefetchStreamingJob(inFlight+residentRunningWorkers(),uploads.length,idleWorkers.length,streamingBudget)) {
          const panelOpen=residentInspectorIsOpen(),mode=residentViewQuery(view.halfHeight,panelOpen,ready);
          // Current foreground and resident queries retain all priority. Only
          // once the outdoor FPS scene has complete current detail/physical
          // coverage, the same reserved optional slot can service native
          // wolf authority without requiring the player to zoom out first.
          const pendingWolf=mode.inspect&&!!wolfGame&&!wolfWork&&!wolfAuthorityWorker&&
            (wolfGame.authorityPending()||wolfGame.controller.diagnostic().transport.queued>0);
          const settledFps=Boolean(pendingWolf&&inspection?.pose.grounded&&!document.hidden&&!deepSurfacePaused&&!panelOpen&&
            coverageComplete&&!selectionDirty&&pending.size===0&&uploads.length===0&&inFlight===0&&
            activeKeys.length===wanted.length&&wanted.every(t=>enabledFine.has(t.key))&&
            inspectionFocusKeys.length>0&&inspectionFocusKeys.every(k=>{const t=tileCache.get(k);return t?.entity.enabled&&inspectionDetail?.get(k,t.serial);}));
          // Hero-scale map views also request mandatory resident facts but have
          // no FPS pose. Do not strand local native authority waiting for one.
          // Keep the existing foreground, idle, resident and memory gates.
          const settledHeroMap=Boolean(pendingWolf&&mode.actors&&!inspection&&!inspectionPending&&!inspectionArmed&&
            (!inspectionLock||inspectionLock.phase==="map")&&!startupInspectionPending&&!touchInspectionRequested&&!vrPreparationRequested&&!vrInspection?.busy&&
            !document.hidden&&!deepSurfacePaused&&!panelOpen&&projectionTransition<=.001&&
            coverageComplete&&!selectionDirty&&pending.size===0&&uploads.length===0&&inFlight===0&&
            activeKeys.length===wanted.length&&wanted.every(t=>enabledFine.has(t.key)));
          const residentRequest=(settledFps||settledHeroMap)&&mode.inspect?residentRequestForView(simulation.tick,residentQueryLimitForView(mode.actors),mode.actors):undefined;
          const residentReady=!residentRequest||residentQueries.readyFor(residentRequest.key,residentRequest.tick);
          const wolfTaken=wolfSpareViewAllowed(mode.inspect,settledFps||settledHeroMap,residentReady)&&!residentQueries.busy&&residentBatches.size===0&&tryWolfNative();
          // Ordinary terrain prefetch stays map-only; the FPS exception is just
          // the existing wolf authority lease, not a new background workload.
          if(!wolfTaken&&!mode.inspect&&measuredStreamingFps>=30)prefetchNext(root);
        }
      }
      if(inFlight===before)break;
    }
  }
  {
    const readyBytes = () => uploads.reduce((sum, job) => sum + estimateGeometryBytes(job.data), 0);
    // Only urgent generation/upload may make room below the ceiling. Optional prefetch cannot evict reusable data.
    const waitingForUrgentJob = inFlight===0&&uploads.length===0&&
      Boolean(nextForegroundTerrainJob(root,wanted,coverageTiles,cachedKeys,retainCoverage));
    const reservationBytes = readyBytes() + (waitingForUrgentJob ? NATURAL_WORKER_SCRATCH_RESERVE_BYTES : 0);
    const cachePressureBytes = () => {
      const ledger=combinedResourcePressureBytes();
      if(!waitingForUrgentJob)return ledger;
      // Urgent request() can be more conservative than reported device VRAM.
      // In idle recovery satisfy both views, without changing the ceiling or
      // evicting wanted/current coverage for optional prefetch.
      const {cpuBytes,gpuBytes}=terrainAdmissionEstimate();
      return urgentTerrainTrimPressure(ledger,cpuBytes+gpuBytes);
    };
    // Observed ledger high-water stays distinct from conservative admission.
    peakCachePressureBytes = Math.max(peakCachePressureBytes, combinedResourcePressureBytes());
    const overCacheBudget = () =>
      shouldTrimCombinedBytes(cachePressureBytes(), streamingBudget, reservationBytes);
    if(!captureStreamingQuiesced&&billboardWarmBytes()&&overCacheBudget())releaseBillboardWarm();
    if(!captureStreamingQuiesced&&wolfPrepared.size&&overCacheBudget())clearWolfPrepared();
    if (!captureStreamingQuiesced && overCacheBudget()) {
      const beforeTrim = cachedGeometryBytes;
      const protect = new Set([
        ...activeKeys,
        ...(lodTransition?.oldKeys ?? []),
        ...wanted.map((t) => t.key),
        ...coverageTiles.map(coverageKey),
        root.key,
      ]);
      const obsolete = [...tileCache.entries()]
        .filter(([key]) => !protect.has(key))
        .sort((a, b) => a[1].used - b[1].used || compareText(a[0], b[0]));
      for (const [key, record] of obsolete) {
        if (!overCacheBudget()) break;
        // MeshInstance destruction releases its mesh reference and GPU buffers.
        if(residenceDraw?.key===key&&residenceDraw.serial===record.serial)clearResidenceDraw();
        else if(residenceOpenDraw?.key===key&&residenceOpenDraw.serial===record.serial)closeResidenceDoor();
        if(caveDraw?.target.key===key&&caveDraw.target.serial===record.serial)clearCaveDraw();
        record.entity.destroy();
        activeFpsForest.delete(key);deferredFpsForest.delete(key);
        tileCache.delete(key);
        inspectionDetail?.drop(key);
        inspectionCachedSourceBytes-=(record.inspectionSource?.charge??0)+(record.caveSource?.bytes??0);
        buildingGlowTiles.delete(key);
        cachedGeometryBytes = Math.max(0, cachedGeometryBytes - record.bytes);
        evictions++;
      }
      const freed = beforeTrim - cachedGeometryBytes;
      if (freed > 0) { cacheTrimEvents++; cacheTrimmedBytes += freed; }
    }
  }
  if (lodTransition) {
    const transition = lodTransition;
    const progress = Math.min(1, (performance.now() - transition.started) / (LOD_BLEND_SECONDS * 1000));
    const t = progress * progress * (3 - 2 * progress);
    const incoming = new Set(transition.newKeys), outgoing = new Set(transition.oldKeys);
    for (const key of new Set([...incoming, ...outgoing])) {
      const record = tileCache.get(key);
      if (!record) continue;
      const common = incoming.has(key) && outgoing.has(key);
      for (const child of record.entity.children as pc.Entity[])
        for (const instance of child.render?.meshInstances ?? [])
          // A finished outgoing mask must not hide a cached patch when later reused.
          instance.setParameter("lodCoverage", progress === 1 ? 1 : common ? 1 : incoming.has(key) ? t : -Math.max(1e-7, t));
      if (progress === 1) record.entity.enabled = incoming.has(key);
    }
    if (progress === 1) lodTransition = undefined;
  }
  // This runs after the terrain transition retires its old entities so a
  // distant canopy can take ownership in the exact frame the fine owner ends.
  const canopyAllowed = tileLayerVisible("fpsDistantCanopy");
  const currentCanopyOwners = new Set(activeKeys);
  const outgoingFineTrees: Tile[] = [];
  if (canopyAllowed) for (const key of lodTransition?.oldKeys ?? []) {
    if (currentCanopyOwners.has(key)) continue;
    const record = tileCache.get(key);
    if (record && record.tile.size <= 8 && record.entity.enabled &&
        (record.entity.findByName("nature")?.enabled ||
          record.entity.findByName("fpsMidNature")?.enabled || record.fpsForest?.replacement.enabled))
      outgoingFineTrees.push(record.tile);
  }
  for (const key of enabledFine) {
    const record = tileCache.get(key);
    const canopy = record?.entity.findByName("fpsDistantCanopy");
    if (record && canopy) canopy.enabled = canopyAllowed &&
      fpsDistantCanopyOwnsFrame(record.tile, currentCanopyOwners.has(key), outgoingFineTrees);
  }
  const poleFeedback =
    poleLimit && performance.now() < poleLimitUntil
      ? ` · ${poleLimit === "north" ? "North" : "South"} pole limit`
      : "";
  // Terrain completion does not imply the current-view Simulation resident
  // query has returned. Read-only presentation; never changes a decision.
  const residentMode = residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready);
  const residentRequest = residentMode.inspect
    ? residentRequestForView(simulation.tick, residentQueryLimitForView(residentMode.actors), residentMode.actors)
    : undefined;
  const residentStatus = residentFactSuffix(
    Boolean(residentRequest),
    Boolean(residentRequest && residentQueries.readyFor(residentRequest.key, residentRequest.tick)),
    // Honesty: a budgeted actor answer is exact but not the whole view.
    Boolean(residentRequest && residentQueries.current?.query.bounded),
  );
  // Coarse terrain may be coherent while mandatory current-view detail is
  // missing, transitioning or still streaming. Avoid false "tiles ready".
  const currentDetailSettled =
    complete && !selectionDirty && !lodTransition && pending.size === 0 &&
    activeKeys.length === wanted.length &&
    wanted.every(tile => activeKeys.includes(tile.key)) &&
    Math.abs(surfaceDetail - (globeCoverageReady() ? localDetailWeight(view.halfHeight) : 1)) < 0.002 &&
    Math.abs(projectionTransition - desiredProjectionTransition) <= 0.001;
  const residentFactPending = Boolean(residentRequest &&
    !residentQueries.readyFor(residentRequest.key, residentRequest.tick));
  // Distant scenery streams behind the initial loading screen's local contract.
  const startupDetailSettled = inspectionStartupDetail
    ? !selectionDirty && inspectionStartupDetail.every(tile => activeKeys.includes(tile.key))
    : currentDetailSettled;
  const genuineInitialReady = (!initialWorldComplete || !staleRecoveryReadyConfirmed) && !startupInspectionPending && ready && initialWorldReady(
    coverageComplete, startupDetailSettled, Boolean(residentRequest), !residentFactPending,
  );
  if(!initialWorldComplete){
    if(startupHistoryComparable&&startupTimingProfile&&performance.now()>=startupProfileCheckAt){
      startupProfileCheckAt=performance.now()+1000;
      if(startupTimingProfile!==currentStartupTimingProfile()){
        startupHistoryComparable=false;
        startupProgress.setHistory([]);
      }
    }
    const state:StartupState={workers:readyWorkers>0,terrain:ready&&coverageComplete,
      detail:ready&&coverageComplete&&startupDetailSettled,
      residents:ready&&coverageComplete&&!residentFactPending,
      inspection:ready&&!startupInspectionPending};
    const work=startupWorkCount(startupPhase(state),coarseKeys,retainCoverage);
    const liveRate=startupWorkRate.update(performance.now(),document.hidden?undefined:work);
    const progress=startupProgress.update(performance.now()-startupWorkStartedAt,state,genuineInitialReady,liveRate);
    showStartupProgress(progress,genuineInitialReady?"Entering the realm…":
      startupPhaseMessage(progress,work,startupDetailSettled,residentRequest,residentFactPending),state,progress.percent===null?startupObservedWork(progress.phase,work,residentRequest):undefined);
  }
  // Only the existing genuine readiness contract can rearm a future independent
  // stale-release recovery. The loading honesty timeout below is not readiness.
  if (!staleRecoveryReadyConfirmed && genuineInitialReady) {
    staleRecoveryReadyConfirmed = true;
    document.documentElement.dataset.advisorWorldReady="true";
    // A genuine world with missing presentation must not rearm the one-shot.
    const shellStyle=getComputedStyle(document.documentElement);
    if(shellStyle.getPropertyValue("--advisor-entry-css").trim()==="1"&&shellStyle.getPropertyValue("--advisor-main-css").trim()==="1")
      try { finishStaleChunkRecovery(true, window.sessionStorage); } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event("advisor:world-ready"));
  }
  if (!initialWorldComplete && genuineInitialReady) {
    initialWorldComplete = true;
    const timing=startupProgress.completedTiming();
    if(startupHistoryComparable&&startupTimingProfile&&timing&&!document.hidden&&startupTimingProfile===currentStartupTimingProfile())
      try{localStorage.setItem(STARTUP_HISTORY_KEY,writeStartupHistory(localStorage.getItem(STARTUP_HISTORY_KEY),startupTimingProfile,timing));}catch{/* UI-only timing history unavailable */}
    // Now that terrain detail AND the first authoritative resident facts exist there
    // is a real world to show, so the overlay may fade. A short delay lets 100% be
    // seen instead of flashing past.
    setTimeout(() => $("loading").classList.add("done"), 350);
  }
  const detailLabel = terrainDetailLabel(coverageComplete, currentDetailSettled);
  // Compose first, then write only on change. A settled, unchanged frame must do
  // zero DOM writes (WP-S009-002-001); previously this text node was rewritten on
  // every rendered frame even though its content was identical.
  const preparingZoom = zoomPreparationLabel(
    projectionTransition, desiredProjectionTransition, !handoffWaitingForDestination,
  );
  const tileStatusText =
    (preparingZoom ?? (projectionTransition >= 0.999
      ? `Globe · ${globePass < GLOBE_PASSES.length ? "refining" : "ready"}`
      : projectionTransition > 0.001
        ? `Handoff · ${Math.round(projectionTransition * 100)}% · ${detailLabel}`
        : `${activeKeys.length || 1} tiles · ${detailLabel}`)) +
    residentStatus + poleFeedback;
  if (tileStatusText !== lastTileStatusText) {
    lastTileStatusText = tileStatusText;
    $("tile-status").textContent = tileStatusText;
  }
}
/**
 * Evidence-only Fantasy Time pin. Set solely by tools/screenshot_tool.py through
 * `advisorWorld.setEvidenceTick`. Gameplay never sets it, and it is never
 * persisted, so normal play always follows the real clock.
 */
/** The campaign this page load belongs to (resume or fresh). */
let campaignIdentity: CampaignRecord | undefined;
/**
 * The single durable history of Simulation-approved campaign changes
 * (WP-S010-008-003). Only `commitJournal` may write it, and only after the
 * change's identity has been derived and validated.
 */
let campaignJournal: CampaignJournal = emptyJournal("no-campaign");
/** Honest state of that history, surfaced to the player and to evidence hooks. */
let journalStatus: { saved: boolean; problem?: string; recovered?: string } = { saved: false };

/** Last resident card render, so an open popup refreshes once per tick, not per frame. */
let lastRenderedPopup: { code: string; tick: number } = { code: "", tick: -1 };

/** Pre-loss snapshot, so recovery can be proven to have changed nothing. */
let pendingLossSnapshot: PreservedState | undefined;
/** Set inside start() so the rebuild helper can refresh actor textures. */
let characterVisualsRefresh: (() => Promise<void>) | undefined;

/**
 * Reads the graphics device's own VRAM tracker. PlayCanvas maintains
 * `_vram` counters for textures and buffers, which is the only truthful source
 * for classes the asset registry cannot see (shadow maps, render targets,
 * engine pools). Returns `undefined` when the engine does not expose it, so the
 * ledger keeps reporting those classes as unmeasured rather than guessing.
 */
function measureDeviceVram(): { textures: number; buffers: number; total: number } | undefined {
  try {
    const device = app?.graphicsDevice as unknown as { _vram?: Record<string, number> } | undefined;
    const vram = device?._vram;
    if (!vram) return undefined;
    const textures = Number(vram.tex ?? 0);
    const buffers = Number(vram.vb ?? 0) + Number(vram.ib ?? 0) + Number(vram.sb ?? 0);
    if (!Number.isFinite(textures) || !Number.isFinite(buffers)) return undefined;
    return { textures, buffers, total: textures + buffers };
  } catch {
    return undefined;
  }
}

/**
 * Measures asset memory the ledger previously reported as unmeasured: loaded
 * textures (RGBA8, plus mipmap headroom) and mesh vertex/index buffers. Values
 * come from the real asset registry, so they are measurements, not guesses.
 * Anything this cannot enumerate stays explicitly unmeasured.
 */
function measureAssetBytes(): { textures: number; meshes: number; byClass: Record<string, number> } {
  const byClass: Record<string, number> = {};
  let textures = 0;
  let meshes = 0;
  const seen = new Set<unknown>();

  const addTexture = (texture: unknown, label: string) => {
    if (!texture || seen.has(texture)) return;
    seen.add(texture);
    const tex = texture as { width?: number; height?: number; name?: string; levels?: unknown[] };
    const width = Number(tex.width) || 0;
    const height = Number(tex.height) || 0;
    if (!width || !height) return;
    // RGBA8 base level plus ~33% for a generated mip chain.
    const bytes = Math.ceil(width * height * 4 * 1.33);
    textures += bytes;
    byClass[label] = (byClass[label] ?? 0) + bytes;
  };

  const scanResource = (resource: unknown, label: string) => {
    if (!resource || typeof resource !== "object") return;
    const record = resource as Record<string, unknown>;
    // A Texture itself.
    if (typeof record.width === "number" && typeof record.height === "number") {
      addTexture(resource, label);
      return;
    }
    // A Material: count its maps.
    for (const key of ["emissiveMap", "diffuseMap", "opacityMap", "normalMap"]) {
      addTexture(record[key], `${label}:${key}`);
    }
    // A Mesh: positions + normals + colors + uvs + indices is already measured
    // for terrain; count only non-terrain meshes to avoid double counting.
    const vertexBuffer = record.vertexBuffer as { numVertices?: number } | undefined;
    const indexBuffer = record.indexBuffer as { numIndices?: number } | undefined;
    if (vertexBuffer || indexBuffer) {
      const verts = Number(vertexBuffer?.numVertices) || 0;
      const indices = Number(indexBuffer?.numIndices) || 0;
      // 8 floats per vertex worst case, 4 bytes per index.
      const bytes = verts * 32 + indices * 4;
      if (bytes > 0) {
        meshes += bytes;
        byClass[label] = (byClass[label] ?? 0) + bytes;
      }
    }
  };

  try {
    for (const asset of app.assets.list()) {
      const type = String((asset as { type?: string }).type ?? "unknown");
      if (type !== "texture" && type !== "material" && type !== "model" && type !== "container") continue;
      scanResource((asset as { resource?: unknown }).resource, `asset:${type}`);
    }
  } catch {
    /* registry unavailable: those classes stay unmeasured */
  }

  if (foliageCardMaterial?.opacityMap) {
    const bytes=foliageCardMaterial.opacityMap.width*foliageCardMaterial.opacityMap.height*4;
    textures+=bytes;
    byClass["nature:woodlandMask"]=bytes;
  }
  return { textures, meshes, byClass };
}
let lastRendererRecovery: RecoveryReport | undefined;
let lastRendererRecoveryAt = 0;

/** The session state a device loss must never alter. */
function currentPreservedState(): PreservedState {
  const focus = flatToLonLat(view.x, view.z);
  return {
    seed: WORLD_SEED,
    fantasyTick: simulation.tick,
    focusLon: focus.lon,
    focusLat: focus.lat,
    heading: -view.yaw || 0,
    selectedCanonicalId: selectedCode || null,
    campaignId: campaignIdentity?.id ?? null,
  };
}

/**
 * Rebuilds renderer-owned resources after a device loss, in the documented order.
 * Textures keep their pixel arrays so they are re-uploaded, never regenerated from
 * the SEED. Returns what was actually rebuilt.
 */
function rebuildRendererResources(): RebuildTarget[] {
  const rebuilt: RebuildTarget[] = [];
  try {
    // Render targets and the app's render loop are owned by PlayCanvas; a
    // devicerestored event has already recreated the default framebuffer.
    rebuilt.push("render-targets");
  } catch { /* report truthfully by omission */ }
  try {
    // The globe surface keeps its pixels for exactly this purpose.
    globe?.surface?.upload?.();
    rebuilt.push("globe-surface");
  } catch { /* report truthfully by omission */ }
  try {
    foliageCardMaterial?.opacityMap?.upload();
    for (const material of [worldMaterial, foliageCardMaterial, terrainMaterial, forestTerrainMaterial, midForestTerrainMaterial, coarseTerrainMaterial, nightGlowMaterial, lampPoolMaterial]) {
      material?.update();
    }
    rebuilt.push("materials");
  } catch { /* report truthfully by omission */ }
  try {
    // Terrain meshes live on retained entities; re-uploading their vertex buffers
    // is what restores them. The geometry data itself is unchanged.
    for (const record of tileCache.values()) {
      for (const mesh of record.entity.findComponents("render"))
        for (const instance of mesh.meshInstances) instance.mesh?.update?.();
    }
    rebuilt.push("terrain-meshes");
  } catch { /* report truthfully by omission */ }
  try {
    void characterVisualsRefresh?.();
    rebuilt.push("actor-textures");
  } catch { /* report truthfully by omission */ }
  return rebuilt;
}

/**
 * Shows the campaign panel only when the campaign could not be loaded (corrupt or
 * unwritable storage). A healthy campaign needs no second confirmation: the player
 * either just chose its seed in the new-campaign dialog or is resuming the world
 * they already accepted. "Start a new campaign" goes through the seed dialog.
 */
function showCampaignProblemPanel(): void {
  const root = document.getElementById("campaign-panel");
  if (!root) return;
  new CampaignPanel(root, { onStartNew: () => startOverCampaign() });
}

/**
 * Reports a campaign problem in the existing alert box. Honest failure surfacing
 * is required: a campaign that cannot be remembered must not look saved.
 */
function showCampaignNotice(message: string): void {
  const box = document.getElementById("error");
  if (!box) return;
  const existing = box.hidden ? "" : (box.textContent ?? "").trim();
  box.hidden = false;
  box.textContent = !existing || existing.includes(message) ? (existing || message) : `${existing} ${message}`;
}
/**
 * Evidence-only Fantasy Time control. `evidenceTickShift` is a constant offset
 * added to the real clock; `evidenceTickPinned` freezes an exact tick for a
 * reproducible capture. Both exist so that EVERY consumer — Simulation advance,
 * the displayed clock, local daylight, resident queries and their freshness
 * test — reads one timeline through `effectiveTick`.
 *
 * Releasing a pin converts the frozen instant into an equivalent offset instead
 * of dropping it. Simulation time can never move backward, so simply removing
 * the pin would strand the world ahead of the clock it is displayed against:
 * a day-watch guard could then be photographed standing its post long after
 * its 06:00-18:00 watch had ended.
 */
let evidenceTickShift = 0;
let evidenceTickPinned: number | undefined;
/** Evidence-clock session state: once a pin is used, this session must never write
 * a durable movement checkpoint, so photographs cannot become saved campaign time. */
let evidenceClock: EvidenceClockState = { used: false };
/** Evidence-only render-scale pin; see setEvidenceRenderScale. */
let evidenceRenderScale: number | undefined;
let graphicsPreferences = readGraphicsPreferences(() => localStorage.getItem(GRAPHICS_PREFERENCES_KEY));
let openGraphicsSettings: (() => void) | undefined;
function applyGraphicsRatio(ratio: number) {
  if(vrInspection?.busy)return;
  if (ratio !== app.graphicsDevice.maxPixelRatio) {
    app.graphicsDevice.maxPixelRatio = ratio;
    if(phoneInspectionSupported)app.updateCanvasSize();
    else app.resizeCanvas();
  }
}

/**
 * The single Fantasy Time authority: the tick the world is actually running.
 * No displayed time may be derived from the browser clock directly.
 */
function effectiveTick(realMs: number) {
  return evidenceTickPinned ?? clock.tickAt(realMs) + evidenceTickShift;
}

/** Last rendered tile-status text, so a settled frame performs no DOM write. */
let lastTileStatusText = "";
const CLICKABLE_KINDS = new Set(["residence", "service", "keep", "well", "field", "garden", "gate", "guard-post", "park"]);
/** Centre the view on a source point, keeping the zoom unless it is too far out to see the target. */
function centreOn(x: number, z: number, maxHalfHeight = view.halfHeight) {
  navigate(x, z, Math.min(view.halfHeight, maxHalfHeight));
}
/** Map scales at or closer than 1/2 are close-up inspection: clicking ground must never re-centre on the village. */
const GROUND_CLICK_NO_RECENTRE_SCALE = 2;
function openSettlementCard(place: (typeof places)[number], returnFocus?: HTMLElement, recentre = true) {
  if (recentre) centreOn(place.x, place.z, place.kind === "city" ? 60 : 25);
  showSettlementPopup(place, populationOf(place), returnFocus);
}
let inspectedResidence: BuildingInfo | undefined;

function houseOccupants(info: BuildingInfo, owner: ReturnType<typeof simulation.projectedResidentByCode>) {
  return owner && residentOccupiesBuilding(owner, info) ? [owner] : [];
}

/**
 * Game-facing click: a building (or gate, field, well) under the point opens its card; ground inside a
 * settlement opens the town card. Both centre the view. Returns false for open country.
 */
function openGameInfoAt(x: number, z: number) {
  const features = featuresFor(tileForPosition(x, z, 12)) as unknown as (BuildingInfo & { x: number; z: number; footprintWidth?: number; footprintDepth?: number })[];
  let best: (typeof features)[number] | undefined, bestDistance = Infinity;
  for (const feature of features) {
    if (!CLICKABLE_KINDS.has(feature.kind) || !feature.name) continue;
    const reach = feature.widthM !== undefined ? metresToSource(Math.max(feature.widthM, feature.depthM ?? feature.widthM) * .55 + 1.5) : Math.max(feature.footprintWidth ?? 0, feature.footprintDepth ?? 0) * .55 + metresToSource(1.5),
      distance = Math.hypot(wrapSourceX(feature.x - x), feature.z - z);
    if (distance <= reach && distance < bestDistance) { best = feature; bestDistance = distance; }
  }
  const settlement = places.find((place) => Math.hypot(wrapSourceX(place.x - x), place.z - z) < (place.kind === "city" ? metresToSource(760) : metresToSource(300)));
  if (best) {
    const known = residentQueries.current?.residents ?? [],
      residence = best.kind === "residence" && best.ownerId ? best : undefined,
      liveOwner = residence?.ownerId
        ? simulation.projectedResidentByCode(residence.ownerId)
        : known.find((resident) => resident.code === best.ownerId),
      owner = liveOwner ?? (best.ownerId ? simulation.residentIdentityByCode(best.ownerId) : undefined),
      inside = residence ? houseOccupants(residence, liveOwner)
        : known.filter((resident) => residentOccupiesBuilding(resident, best) &&
        (best.kind !== "service" || residentInsideRenderedService(resident, best)));
    centreOn(best.x, best.z);
    inspectedResidence = residence;
    showBuildingPopup(best, settlement, owner, inside);
    return true;
  }
  const wild = nearbyWilderness(x,z,metresToSource(120),8).find(site=>Math.hypot(wrapSourceX(site.x-x),site.z-z)<metresToSource(site.radiusM));
  if(wild){showWildernessPopup(wild);return true;}
  if (settlement) {
    // Close zoom (1/2 or nearer): show the card but keep the camera where the player is looking.
    openSettlementCard(settlement, undefined, scaleValueForHalfHeight(view.halfHeight) > GROUND_CLICK_NO_RECENTRE_SCALE);
    return true;
  }
  return false;
}
function inspectCell(screenX: number, screenY: number) {
  const lens = camera.camera!;
  // Only visible world geometry inside this exact camera's current clip
  // range is eligible for inspection. An uncapped 600 km march unnecessarily
  // rechecked thousands of authoritative slope probes over unseen terrain.
  const maxRayDistance = Math.min(600000, lens.farClip);
  const origin = lens.screenToWorld(screenX, screenY, 0);
  const far = lens.screenToWorld(screenX, screenY, maxRayDistance);
  const direction = far.clone().sub(origin).normalize();
  // Click the FIRST composed 3D face, not whichever ground cell survives an
  // 8-unit ray jump past a narrow, genuinely non-walkable cliff.
  const hit = firstComposedSurfaceRayHitDistance(maxRayDistance, distance => {
    const point = origin.clone().add(direction.clone().mulScalar(distance)),
      source = renderFrame.renderToSource(point.x, point.z);
    return point.y - elevationToRenderY(visibleSurfaceElevation(finalSurfaceAt(source.x, source.z)));
  });
  if (hit === null) return;
  const point = origin.add(direction.mulScalar(hit));
  {
    const ground = renderFrame.renderToSource(point.x, point.z);
    if (openGameInfoAt(ground.x, ground.z)) { $("cell-panel").hidden = true; return; }
  }
  try {
    const source = renderFrame.renderToSource(point.x, point.z),
      canonical = renderFrame.renderToLonLat(point.x, point.z),
      cell = cellAt(source.x, source.z),
      surface = finalSurfaceAt(source.x, source.z),
      elevation = visibleSurfaceElevation(surface),
      hierarchy = cellSeed(cell.x, cell.z),
      canonicalId = canonicalCellId(canonical.lon, canonical.lat);
    selectedCode = canonicalId;
    $("cell-panel").hidden = false;
    $("cell-biome").textContent = surface.material;
    // Seeded proper name of the nearest named building, street, gate or wall within ~15 m.
    {
      const radius = metresToSource(15), named = (featuresFor(tileForPosition(source.x, source.z, 12)) as { name?: string; kind: string; x: number; z: number; service?: string }[])
        .filter((feature) => feature.name)
        .map((feature) => ({ feature, distance: Math.hypot(wrapSourceX(feature.x - source.x), feature.z - source.z) }))
        .filter((entry) => entry.distance <= radius)
        .sort((a, b) => a.distance - b.distance)[0]?.feature;
      $("cell-name").hidden = !named;
      $("cell-name").textContent = named ? `${named.name} · ${(named.service || named.kind).replaceAll("-", " ")}` : "";
    }
    $("cell-coordinates").textContent =
      `${coordinateLabel(canonical, true)} · ${hierarchy.parent.parent.parent.landform}`;
    $("cell-code").textContent = canonicalId;
    $("cell-code").dataset.canonicalId = canonicalId;
    $("cell-height").textContent = `${elevation.toFixed(1)} m`;
    $("cell-height").title =
      `Canonical position: lon ${canonical.lon.toFixed(9)}, lat ${canonical.lat.toFixed(9)}, elevation ${elevation.toFixed(2)} m`;
    $("cell-tile").textContent = `${cell.tile} · derived render tile`;
    // Show the actual composed upper walking surface, not a speculative
    // render material: a road or bridge can be legal where raw ground is not.
    const walkingSurface = {
      bridge: "bridge deck", road: "graded road", difficult: "difficult ground",
      open: "open ground", blocked: "blocked",
    }[surface.traversal];
    $("cell-walkable").textContent = `${surface.walkable ? "Yes" : "No"} · ${walkingSurface}`;
    // A traversable final surface is not automatically legal resident footing
    // (e.g. dry ground at the waterline). Do not imply a whole route is valid.
    $("cell-footing").textContent = residentWalkableSurface(surface) ? "Legal at point" : "Not legal at point";
    $("copy-status").textContent = "";
    const patch = hierarchy.parent,
      district = patch.parent,
      region = district.parent,
      province = region.parent;
    const levels = [
      ["Derived source · Province · 2 km", province.code],
      ["Derived source · Region · 200 m", region.code],
      ["Derived source · District · 20 m", district.code],
      ["Derived source · Patch · 4 m", patch.code],
      ["Derived source · Cell · 2 m", hierarchy.code],
    ];
    $("seed-levels").replaceChildren(
      ...levels.map(([name, code]) => {
        const li = document.createElement("li");
        li.textContent = name;
        const text = document.createElement("code");
        text.textContent = code;
        li.append(text);
        return li;
      }),
    );
  } catch {
    /* A click past the finite realm boundary has no logical cell. */
  }
}
/** An explicit viewpoint change exposes real SEED relief; zoom stays fixed.
 * The same camera angle is supplied to tile bounds and resident queries so
 * the extra visible valley/crest is actually streamed, not an empty border. */
function setTerrainReliefView(enabled: boolean, updateNow = true) {
  if(enabled){
    if(inspection?.touch)return;
    if(inspection||inspectionLock?.phase==="requesting")leaveDesktopInspection("previous-map");
    if(inspectionArmed)clearInspectionEntry();
  }
  bridgeInspectionAngle = enabled;
  view.elevationAngle = enabled ? Math.PI / 6 : undefined;
  residentSearchWindow = undefined;
  const control = document.getElementById("relief-view");
  if (control) {
    control.setAttribute("aria-pressed", String(enabled));
    control.title = enabled ? "Restore normal map angle and scenery" :
      "Inspect canonical cliff and valley relief without foreground trees";
  }
  // Presentation only: keep the same generated tree/rock meshes cached, but
  // let the explicit terrain-inspection camera see actual cliffs and valleys.
  // Returning to the map restores scenery instantly; no world state is rewritten.
  setLayers();
  if (updateNow) updateCamera();
}

function setupGraphicsControls() {
  const gear = $<HTMLButtonElement>("graphics-settings-button");
  const dialog = $<HTMLDialogElement>("graphics-settings");
  const distance = $<HTMLSelectElement>("graphics-distance"), quality = $<HTMLSelectElement>("graphics-quality");
  const feedback = $("graphics-settings-feedback");
  const labels = { auto: "Auto (adaptive)", low: "Low (50%)", medium: "Medium (75%)", high: "High (100%)" };
  distance.replaceChildren(...FPS_DISTANCES.map(value => new Option(`${value} m`, String(value))));
  quality.replaceChildren(...GRAPHICS_QUALITIES.map(value => new Option(labels[value], value)));
  const reflect = () => {
    distance.value = String(graphicsPreferences.distanceM);
    quality.value = graphicsPreferences.quality;
  };
  const save = (value: GraphicsPreferences) => {
    const distanceChanged = value.distanceM !== graphicsPreferences.distanceM;
    const qualityChanged = value.quality !== graphicsPreferences.quality;
    graphicsPreferences = value;
    reflect();
    const persisted = storeGraphicsPreferences(text => localStorage.setItem(GRAPHICS_PREFERENCES_KEY, text), value);
    feedback.hidden = persisted;
    feedback.textContent = persisted ? "" : "This browser could not save these settings. They still apply until you reload.";
    if (qualityChanged) applyGraphicsRatio(evidenceRenderScale ??
      fixedGraphicsRatio(value.quality, devicePixelRatio) ?? (devicePixelRatio || 1));
    if (distanceChanged && inspection) { selectionDirty = true; updateCamera(); }
  };
  distance.onchange = quality.onchange = () => save(validGraphicsPreferences({
    distanceM: Number(distance.value), quality: quality.value,
  }));
  $<HTMLButtonElement>("graphics-reset").onclick = () => save({ ...DEFAULT_GRAPHICS });
  const close = () => {
    dialog.close();
    if (inspectionLock?.phase === "paused") {
      canvas.focus({ preventScroll: true });
      if (!inspectionLock.resume()) inspectionLock.leave("inspect-location");
    } else gear.focus({ preventScroll: true });
  };
  $<HTMLButtonElement>("graphics-settings-close").onclick = close;
  $<HTMLButtonElement>("graphics-done").onclick = close;
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  openGraphicsSettings = () => {
    if (!gameplayCanUse()||dialog.open||vrInspection?.busy) return;
    pressed.clear(); inspectionInput.clear(); touchInspectionHud?.clear();
    if (inspectionLock?.phase === "immersive") inspectionLock.pause();
    reflect();
    dialog.showModal();
    distance.focus({ preventScroll: true });
  };
  gear.onclick = openGraphicsSettings;
}

function setupControls() {
  // Register before TV remote's capture listeners and all ordinary controls.
  // Recovery UI remains usable, and an existing XR session can always exit.
  const bootInputs=createBootInputGate();
  const guard=(event:Event)=>{
    const target=event.target instanceof Element?event.target:undefined;
    const key=event instanceof KeyboardEvent?event:undefined;
    const recovery=target?.closest("#advisor-critical-recovery,#error,#campaign-panel");
    if(recovery&&(!key||["Tab","Enter"," ","Escape"].includes(key.key)||target?.matches("input,textarea,[contenteditable=true]")))return;
    if(vrInspection?.busy&&(target?.closest("#advisor-enter-vr")||key?.key==="Escape"))return;
    if(!bootInputs.blocks(gameplayCanUse(),event.type,key?.code,key?.repeat))return;
    event.stopImmediatePropagation();
    // Do not block browser-level shortcuts; they cannot reach game handlers.
    if(event.cancelable&&!(key&&(key.ctrlKey||key.metaKey)))event.preventDefault();
  };
  for(const type of ["pointerdown","pointermove","pointerup","click","dblclick","contextmenu","wheel","touchstart","touchmove","touchend","keydown","keyup","change","input"])
    window.addEventListener(type,guard,{capture:true,passive:false});
  document.addEventListener("visibilitychange",()=>syncGameplayGate());
  setupGraphicsControls();
  {
    const status=document.createElement("div");
    status.id="inspection-hint";
    status.setAttribute("role","status");
    Object.assign(status.style,{position:"fixed",bottom:"94px",left:"50%",transform:"translateX(-50%)",zIndex:"30",
      padding:"8px 12px",color:"#fff",background:"#191914e8",borderRadius:"6px",font:"14px system-ui",pointerEvents:"none"});
    status.hidden=true;document.body.append(status);inspectionHint=status;
    const action=document.createElement("button");
    action.id="residence-door-action";action.type="button";action.hidden=true;
    action.textContent="Open door";
    Object.assign(action.style,{position:"fixed",bottom:"148px",left:"50%",
      transform:"translateX(-50%)",zIndex:"31",minHeight:"44px"});
    action.addEventListener("click",event=>{
      event.stopPropagation();
      if(offerVisibleResidenceDoor()&&!inspection?.touch)canvas.focus({preventScroll:true});
    });
    document.body.append(action);residenceDoorAction=action;
    const talk=document.createElement("button");talk.id="resident-talk-action";talk.type="button";talk.hidden=true;
    Object.assign(talk.style,{position:"fixed",bottom:"148px",left:"50%",transform:"translateX(-50%)",zIndex:"31",minHeight:"44px",maxWidth:"min(36rem,calc(100vw - 32px))",whiteSpace:"normal"});
    talk.addEventListener("click",event=>{event.stopPropagation();offerDirectResidentTalk?.();});document.body.append(talk);residentTalkAction=talk;
  }
  tvControls=mountTvRemote(canvas,tvRemote,{
    enabled:()=>tvEnabled,canUse:gameplayCanUse,
    inFps:()=>!!inspection,
    enter:()=>{if(inspectionAtLimit()){touchInspectionRequested=true;inspectionEntryRetryAt=0;selectionDirty=true;}else $("zoom-in").click();},
    interact:()=>offerTvPrompt(residenceDoorAction,offerVisibleResidenceDoor)||offerTvPrompt(residentTalkAction,()=>offerDirectResidentTalk?.()),
    pan:(key,down)=>{if(down)pressed.add(key);else pressed.delete(key);},
    clear:()=>pressed.clear(),
    setEnabled(enabled){
      if(enabled===tvEnabled||vrInspection?.busy)return;
      if(inspection?.touch)endTouchInspection(true);
      else if(inspection)leaveDesktopInspection("inspect-location");
      clearInspectionEntry();startupInspectionPending=false;vrPreparationRequested=false;tvEnabled=enabled;
      try{localStorage.setItem("advisor-tv-remote",enabled?"on":"off");}catch{}
      if(enabled){inspectionDetail??=createInspectionDetailCache();touchInspectionRequested=true;inspectionEntryRetryAt=0;selectionDirty=true;}
      else touchInspectionRequested=false;
      tvRemote.clear();
    }
  });
  if(inspectionInputSupported){
    inspectionLock=createInspectionLock({
      owns:()=>document.pointerLockElement===canvas,
      request:()=>canvas.requestPointerLock(),
      release:()=>document.exitPointerLock(),
      began(){
        if(!gameplayCanUse()||!inspectionPending||!inspectionAtLimit()){
          inspectionLock?.leave("previous-map");return;
        }
        inspection=inspectionPending;inspectionPending=undefined;inspectionArmed=false;inspectionLookSamples=0;residentPickGeneration++;
        pressed.clear();inspectionInput.clear();
        desktopInspectionFov??=camera.camera!.fov;
        document.body.classList.add("inspection-mode");
        showInspectionHint(inspectionControlsHint);
        updateCamera();
      },
      resumed(){
        if(!gameplayCanUse()){inspectionLock?.leave("previous-map");return;}
        inspectionLookSamples=0;
        pressed.clear();inspectionInput.clear();
        showInspectionHint(inspectionControlsHint);
      },
      finished:finishDesktopInspection,
      failed(){
        inspectionPending=undefined;
        if(inspection&&!inspection.touch)showInspectionHint(inspectionCaptureHint);
        else if(inspectionArmed)showInspectionHint("Click the map to enter first-person inspection.");
      },
    });
    document.addEventListener("pointerlockchange",()=>inspectionLock?.change());
    document.addEventListener("pointerlockerror",()=>inspectionLock?.error());
    document.addEventListener("mousemove",event=>{
      if(gameplayCanUse()&&!vrInspection?.busy&&inspection&&document.pointerLockElement===canvas&&document.activeElement===canvas){
        if(event.movementX===0&&event.movementY===0)return;
        if(inspectionRecenterMotion(++inspectionLookSamples,event.movementX,event.movementY))return;
        inspection.pose=lookInspection(inspection.pose,event.movementX,event.movementY);
      }
    });
    canvas.addEventListener("blur",()=>{inspectionInput.clear();});
    window.addEventListener("blur",()=>{
      inspectionInput.clear();if(!vrInspection?.busy){inspectionLock?.leave("previous-map");clearInspectionEntry();}
    });
  }
  if(phoneInspectionSupported){
    touchInspectionHud=mountTouchInspection(canvas,touchInspectionInput,
      ()=>gameplayCanUse()&&!!inspection?.touch&&!tvEnabled&&!touchInspectionBlocked()&&!vrInspection?.busy,
      (dx,dy)=>{if(inspection?.touch)inspection.pose=lookTouchInspection(inspection.pose,dx,dy);},
      {
        scope:()=>activePropsPilot?.pilot,
        run:action=>{interactNearbyPilotProp(action);},
      });
    window.addEventListener("resize",()=>touchInspectionHud?.clear());
    window.addEventListener("blur",()=>touchInspectionHud?.clear());
    document.addEventListener("visibilitychange",()=>{if(document.hidden)touchInspectionHud?.clear();});
  }
  $<HTMLSelectElement>("map-scale").replaceChildren(
    ...SCALE_LADDER.map((value) => {
      const option = document.createElement("option");
      option.value = String(value);
      const footprint = CANONICAL_PLANET_DIAMETER * value / 10000;
      option.textContent = `${scaleOptionLabel(value)} · ${distanceLabel(footprint)}`;
      return option;
    }),
  );
  $<HTMLSelectElement>("map-scale").onchange = (event) =>
    navigate(
      view.x,
      view.z,
      halfHeightForCanonicalFootprint(
        (CANONICAL_PLANET_DIAMETER *
          Number((event.target as HTMLSelectElement).value)) /
          10000,
      ),
    );
  $("compass").onclick = () => {
    view.yaw = 0;
    updateCamera();
  };
  $("relief-view").onclick = () => setTerrainReliefView(!bridgeInspectionAngle);
  const pointers = new Map<number, { x: number; y: number }>();
  let startX = 0,
    startY = 0,
    moved = false,
    panStarted = false,
    lastPinch = 0;
  const endPointer = (pointerId: number) => {
    const ended = pointers.delete(pointerId);
    lastPinch = 0;
    if (ended && pointers.size === 1) {
      // A pinch is not a tap, but a pan still needs intentional movement.
      const [remaining] = pointers.values();
      startX = remaining.x;
      startY = remaining.y;
      panStarted = false;
      moved = true;
    }
  };
  clearGameplayMapGesture=()=>{
    for(const id of pointers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    pointers.clear();moved=true;panStarted=false;lastPinch=0;
  };
  canvas.addEventListener("pointerdown", measureInput<PointerEvent>((event) => {
    if(vrInspection?.busy)return;
    if(!tvEnabled&&inspection&&!inspection.touch&&inspectionLock?.phase==="map"&&event.pointerType==="mouse"){
      event.preventDefault();canvas.focus({preventScroll:true});
      inspectionPending=inspection;
      if(!inspectionLock.attempt())inspectionPending=undefined;
      return;
    }
    if(inspection||inspectionLock?.phase==="requesting"||startupInspectionPending)return;
    if(inspectionArmed&&event.pointerType==="mouse"){event.preventDefault();offerInspection();return;}
    // A newer tap or drag invalidates an outstanding GPU selection readback.
    residentPickGeneration++;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic browser tests */
    }
    canvas.focus({ preventScroll: true });
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startX = event.clientX;
    startY = event.clientY;
    moved = false;
    panStarted = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      moved = true;
    }
  }));
  canvas.addEventListener("pointermove", measureInput<PointerEvent>((event) => {
    if(inspection||inspectionLock?.phase==="requesting")return;
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch > 0 && distance > 0)
        navigate(view.x, view.z, (view.halfHeight * lastPinch) / distance);
      lastPinch = distance;
      moved = true;
      return;
    }
    if (!panStarted) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) <= 5)
        return;
      moved = true;
      panStarted = true;
      panScreen(startX, startY, event.clientX, event.clientY);
    } else panScreen(previous.x, previous.y, event.clientX, event.clientY);
  }));
  canvas.addEventListener("pointerup", measureInput<PointerEvent>((event) => {
    if(vrInspection?.busy)return;
    if(event.button===0&&event.pointerType==="mouse"&&inspection&&!inspection.touch&&
       document.pointerLockElement===canvas&&document.activeElement===canvas&&offerResidenceDoor(true)){
      event.preventDefault();endPointer(event.pointerId);return;
    }
    if(inspection||inspectionLock?.phase==="requesting"){endPointer(event.pointerId);return;}
    if (!moved && pointers.size === 1 && projectionTransition <= 0.001) {
      // A click on a villager opens its character popup; anywhere else inspects the ground.
      const resident = pickResidentAt?.(event.clientX, event.clientY);
      // Inspect the already-visible resident without moving the map and invalidating terrain coverage.
      // Camera focus is a separate explicit action; selection must keep its world context.
      if (resident && verifyResidentAtTap) {
        const generation = residentPickGeneration, x = event.clientX, y = event.clientY;
        // A resident behind an opaque 3D wall is not actually selectable,
        // even when its projected 44px touch target overlaps that wall.
        void verifyResidentAtTap(resident, x, y).then(visible => {
          if (generation !== residentPickGeneration) return;
          if (visible) showNpcPopup(resident, simulation.tick);
          else { hideNpcPopup(); inspectCell(x - canvas.getBoundingClientRect().left, y - canvas.getBoundingClientRect().top); }
        });
      } else { hideNpcPopup(); inspectCell(event.clientX - canvas.getBoundingClientRect().left, event.clientY - canvas.getBoundingClientRect().top); }
    }
    endPointer(event.pointerId);
  }));
  canvas.addEventListener("pointercancel", measureInput<PointerEvent>((event) => {
    endPointer(event.pointerId);
  }));
  canvas.addEventListener(
    "wheel",
    measureInput<WheelEvent>((event) => {
      event.preventDefault();
      if(vrInspection?.busy)return;
      if(inspection?.touch)return;
      const action=inspectionWheelAction(inspection?"immersive":inspectionInputSupported?"map":"disabled",
        inspectionAtLimit()&&!pointers.size,event.deltaY,event.ctrlKey||event.metaKey);
      if(action==="exit-current"){leaveDesktopInspection("inspect-location");return;}
      if(action==="enter"){offerInspection();return;}
      if(action==="hold")return;
      navigate(
        view.x,
        view.z,
        view.halfHeight * Math.exp(event.deltaY * 0.0015),
      );
    }),
    { passive: false },
  );
  // Place rows in the settlement card (notable places, nearby sites, neighbours) centre the camera on
  // the place at Hero zoom; the card stays open so the next place can be picked.
  setPopupNavigator((x, z, ref) => {
    // Camera-only owned-home inspection faces its SEED-resolved front door;
    // unchanged Simulation, resident position, route, home ID, and collision.
    const facing = popupOwnedHomeFacing(ref);
    if (facing !== undefined) {
      view.yaw = facing;
      // An explicit "Show entrance" action should actually show the real
      // owned front wall from the street, rather than inspect the roof from
      // above. Keep the actor and SEED doorway fixed; make one camera update
      // after both pose and focus change, not two streaming requests.
      setTerrainReliefView(true, false);
    }
    navigate(x, z, popupFocusHalfHeight(ref, HERO_HALF_HEIGHT, innerHeight));
    // Keep the exact inspected door labelled when the portrait character
    // inspector closes to reveal its actual front-wall geometry.
    focusedOwnedDoorPin = facing === undefined ? undefined : {
      x: view.x, z: view.z, yaw: view.yaw,
      y: finalSurfaceAt(view.x, view.z).surfaceHeight + 0.12,
      homeEntrance: document.getElementById("npc-home-entrance")?.textContent?.trim() ?? "",
    };
  });
  setPopupResidentFocus(code => {
    const resident = simulation.projectedResidentByCode(code);
    if (!resident) return false;
    const point = residentFocusPoint(resident);
    navigate(point.x, point.z, HERO_HALF_HEIGHT);
    $("cell-panel").hidden = true;
    return true;
  });
  $("home").onclick = () => {
    view.yaw = -0.22;
    navigate(villages[0].x, villages[0].z + metresToSource(6), HERO_HALF_HEIGHT);
    $("cell-panel").hidden = true;
  };
  $("focus-gate-watch").onclick = () => {
    const place = nearestPlace(view.x, view.z);
    if (!place) return;
    const coverage = guardCoverageAt(place, simulation.tick);
    // An actually staffed gate is preferable to a different SEED gate whose
    // assigned guard has not legally arrived. Never invent vacancy coverage.
    const watch = coverage.find(gate => gate.onDuty > 0) ?? coverage[0];
    const gate = settlementExteriorFor(place).gates[watch?.gateIndex ?? 0];
    if (!gate) return;
    const post = residentGateWatchFocus(watch?.residentCodes,
      code => simulation.projectedResidentByCode(code), gate.guardPosts[0] ?? gate);
    // Navigation is a camera-only visit to an actual SEED duty position.
    // The cold population worker may still be preparing unrelated residents.
    // Frame physically present on-duty residents at Hero scale without moving them.
    // This only moves the observer camera; it never moves or creates guards.
    navigate(post.x, post.z, HERO_HALF_HEIGHT);
    focusedWatchCodes = watch?.residentCodes ?? [];
    $("focus-gate-watch").title = watch
      ? `Gate ${watch.gateIndex + 1}: ${watch.onDuty}/${watch.required} guards physically present`
      : "Gate watch unavailable";
    $("cell-panel").hidden = true;
  };
  $("overview").onclick = () => {
    // Realm view changes scale only; the separate compass control resets north.
    // Do not rotate the player's focus during globe/local zoom handoff.
    const wasGlobe = document.body.classList.contains("globe-mode");
    document.body.classList.add("globe-mode");
    globeFit = (PLANET_RADIUS * innerHeight) / (2 * freeRadius());
    document.body.classList.toggle("globe-mode", wasGlobe);
    navigate(view.x, view.z, Math.max(GLOBE_FROM, globeFit));
  };
  $("zoom-in").onclick = () => {
    if(!inspection&&inspectionAtLimit()){
      if(phoneInspectionSupported||tvEnabled){touchInspectionRequested=true;inspectionEntryRetryAt=0;selectionDirty=true;return;}
      if(inspectionInputSupported){offerInspection();return;}
    }
    navigate(view.x, view.z, view.halfHeight / 1.4);
  };
  $("zoom-out").onclick = () => {
    if(vrInspection?.busy)return;
    if(inspection?.touch){touchInspectionRequested=false;endTouchInspection(true);return;}
    if(inspection){leaveDesktopInspection("inspect-location");return;}
    navigate(view.x, view.z, view.halfHeight * 1.4);
  };
  $("rotate").onclick = () => {
    view.yaw += Math.PI / 4;
    updateCamera();
  };
  $("close-cell").onclick = () => {
    $("cell-panel").hidden = true;
  };
  setupTravel();
  $("copy-code").onclick = async () => {
    try {
      await navigator.clipboard.writeText(selectedCode);
      $("copy-status").textContent = "Canonical planet ID copied";
    } catch {
      $("copy-status").textContent = "Select the canonical ID above to copy it.";
    }
  };
  for (const key of ["structures", "nature", "grid"] as const)
    $<HTMLInputElement>(key).onchange = (event) => {
      layers[key] = (event.target as HTMLInputElement).checked;
      setLayers();
    };
  window.addEventListener("keydown", measureInput<KeyboardEvent>((event) => {
    if(event.defaultPrevented)return;
    if(vrInspection?.busy){if(event.key==="Escape")vrInspection.stop();event.preventDefault();return;}
    if(!gameplayCanUse())return;
    if ($<HTMLDialogElement>("graphics-settings").open||document.querySelector("#direct-resident-dialog[open]")) return;
    if((event.code==="KeyF"||event.code==="KeyG")&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&
      document.activeElement===canvas&&document.pointerLockElement===canvas&&interactNearbyPilotProp(event.code==="KeyG"?"toss":"push")){event.preventDefault();return;}
    if(!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&document.activeElement===canvas&&document.pointerLockElement===canvas&&
       (event.code==="KeyL"?toggleResidenceLightBoard():/^Digit[1-9]$/.test(event.code)&&switchResidenceRoom(Number(event.code.slice(-1))-1))){event.preventDefault();return;}
    if(event.code==="KeyE"&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&
       document.activeElement===canvas&&document.pointerLockElement===canvas){
      const offer=currentDoorLightSwitchOffer();
      if(offer){offerPhysicalDoorLight(offer);event.preventDefault();return;}
      if(offerResidenceDoor()){event.preventDefault();return;}
      if(offerDirectResidentTalk?.()){event.preventDefault();return;}
    }
    if (event.code === "KeyP" && document.activeElement === canvas &&
        !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) {
      openGraphicsSettings?.(); event.preventDefault(); return;
    }
    if(event.key==="Escape"&&inspection?.touch){touchInspectionRequested=false;endTouchInspection(true);event.preventDefault();return;}
    if(event.key==="Escape"&&(inspection||inspectionArmed||inspectionLock?.phase==="requesting")){
      leaveDesktopInspection("previous-map");clearInspectionEntry();event.preventDefault();return;
    }
    if (document.activeElement !== canvas) return;
    if(inspection||inspectionLock?.phase==="requesting"){
      if(!event.ctrlKey&&!event.metaKey&&!event.getModifierState("AltGraph")){
        // Alt itself and Alt+WASD are legitimate inspection controls, but an
        // arbitrary Alt shortcut should not be captured by the game.
        if(inspection&&document.pointerLockElement===canvas&&inspectionInput.down(event.code,event.repeat)){
          event.preventDefault();return;
        }
        if(event.altKey)return;
        // Keep map shortcuts and arrow scrolling out of the locked canvas; Tab
        // can still move focus to an overlay, which clears the movement keys.
        if(event.key.length===1||/^Arrow/.test(event.key)||event.key==="Enter")event.preventDefault();
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat && projectionTransition <= .001) {
        const selected = pickResidentByKeyboard?.();
        if (selected && verifyResidentAtTap) {
          const generation = ++residentPickGeneration;
          void verifyResidentAtTap(selected.resident, selected.clientX, selected.clientY).then(visible => {
            if (generation !== residentPickGeneration || !visible) return;
            showNpcPopup(selected.resident, simulation.tick);
            document.querySelector<HTMLButtonElement>(".npc-close")?.focus({ preventScroll: true });
          });
        }
      }
      return;
    }
    if (
      [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "w",
        "a",
        "s",
        "d",
        "q",
        "e",
      ].includes(event.key)
    ) {
      pressed.add(event.key);
      event.preventDefault();
    }
  }));
  window.addEventListener("keyup", measureInput<KeyboardEvent>((event) => {pressed.delete(event.key);inspectionInput.up(event.code);}));
  window.addEventListener("blur", () => pressed.clear());
  let lastPhoneSize="";
  const resizeWorld = () => {
    // The phone canvas CSS follows the layout viewport. The visual viewport
    // can otherwise fit stale landscape overflow and report a much larger
    // innerWidth during rotation. Resize the render buffer, not the CSS box.
    const w=phoneInspectionSupported?canvas.clientWidth:innerWidth;
    const h=phoneInspectionSupported?canvas.clientHeight:innerHeight;
    // Keep the last real view while the page is hidden or minimised.
    if(w<1||h<1)return;
    if(phoneInspectionSupported){
      const key=w+"x"+h;
      if(key===lastPhoneSize)return;
      lastPhoneSize=key;
      app.updateCanvasSize();
    }else app.resizeCanvas();
    view.aspect = w / h;
    view.pixels = Math.min(h, 1000);
    streamingBudget = streamingBudgetForPool(w, h, generationWorkers, deviceMemoryGB);
    if (projectionTransition > 0.001)
      globeFit = (PLANET_RADIUS * h) / (2 * freeRadius());
    updateCamera();
  };
  window.addEventListener("resize",resizeWorld);
  if(phoneInspectionSupported){
    new ResizeObserver(resizeWorld).observe(canvas);
    resizeWorld();
  }
}
function setupTravel() {
  const continent = $<HTMLSelectElement>("continent-select"),
    country = $<HTMLSelectElement>("country-select"),
    city = $<HTMLSelectElement>("city-select"),
    village = $<HTMLSelectElement>("village-select");
  const options = (
    select: HTMLSelectElement,
    items: { value: string; name: string }[],
  ) => {
    select.replaceChildren(
      ...items.map((item) => new Option(item.name, item.value)),
    );
  };
  const updateVillages = () =>
    options(
      village,
      villages
        .filter((v) => v.id.startsWith(city.value + "/"))
        .map((v) => ({ value: v.id, name: v.name })),
    );
  const updateCities = () => {
    const c = countries.find((c) => c.code === country.value)!;
    simulation.setInterest(c.code);
    options(
      city,
      cities
        .filter((t) => t.continent === c.continent && t.country === c.id)
        .map((t) => ({ value: t.id, name: t.name })),
    );
    updateVillages();
  };
  const updateCountries = () => {
    options(
      country,
      countries
        .filter((c) => c.continent === Number(continent.value))
        .map((c) => ({ value: c.code, name: c.name })),
    );
    updateCities();
  };
  options(
    continent,
    continents.map((c) => ({ value: String(c.id), name: c.name })),
  );
  updateCountries();
  continent.onchange = updateCountries;
  country.onchange = updateCities;
  city.onchange = updateVillages;
  $("open-travel").onclick = () => {
    $("travel-panel").hidden = !$("travel-panel").hidden;
  };
  $("close-travel").onclick = () => {
    $("travel-panel").hidden = true;
  };
  $("visit-city").onclick = () => {
    const place = cities.find((p) => p.id === city.value)!;
    // Frame the destination streets for orientation.
    navigate(place.x, place.z, HERO_HALF_HEIGHT * 4);
    simulation.setFocus(place);
    $("travel-panel").hidden = true;
  };
  $("visit-village").onclick = () => {
    const place = villages.find((p) => p.id === village.value)!;
    navigate(place.x, place.z + metresToSource(6), HERO_HALF_HEIGHT * 4);
    simulation.setFocus(place);
    $("travel-panel").hidden = true;
  };
  // Exact non-canvas counterpart to clicking a visible map label: the same
  // SEED-backed place record enters the same read-only inspector.
  const inspect = (place: (typeof places)[number] | undefined) => {
    if (!place) return;
    $("travel-panel").hidden = true;
    openSettlementCard(place, $("open-travel"));
  };
  $("inspect-city").onclick = () => inspect(cities.find((p) => p.id === city.value));
  $("inspect-village").onclick = () => inspect(villages.find((p) => p.id === village.value));
}
async function start() {
  $("world-seed").textContent = WORLD_SEED;
  // Resolve the campaign once at startup: resume the stored one, create the first
  // one, or report honestly that storage refused. Never silently restart a
  // timeline the player already has.
  const campaignLoad = resolveCampaign();
  campaignIdentity =
    campaignLoad.state === "resumed" || campaignLoad.state === "created" ? campaignLoad.record : undefined;
  if(campaignIdentity)void import("./dog-game-feed.ts").then(({createDogGameFeed})=>{
    dogGameFeed=createDogGameFeed(()=>campaignIdentity);
  }).catch(error=>console.warn("Dog frontage evidence unavailable",error));

  // The seed dialog (bootstrap.ts) already made the player's choice explicit; only
  // a broken or unwritable campaign record needs the panel, and it never blocks play.
  if (campaignLoad.state === "unreadable" || campaignLoad.state === "unavailable") showCampaignProblemPanel();

  if (campaignLoad.state === "unreadable") {
    // Deliberately do NOT create a replacement; the record is reported instead.
    showCampaignNotice(
      `Saved campaign unreadable: ${campaignLoad.reason} A fresh campaign was not started automatically.`,
    );
  }
  setText($("fantasy-time"), clock.labelForLocalTick(clock.tickAt(Date.now()), flatToLonLat(view.x, view.z).lon));
  // The header only ever shows the local time at the map focus; global (realm) time stays internal.
  const clockEyebrow = document.querySelector(".world-clock .eyebrow");
  if (clockEyebrow) clockEyebrow.textContent = "LOCAL TIME · 24×";
  const device = await createRenderer(canvas);
  debugLog.record(device.deviceType === "webgpu" ? "renderer-webgpu" : "renderer-webgl2");
  canvas = device.canvas as HTMLCanvasElement;
  device.on("devicelost", () => {
    debugLog.record("renderer-lost");
    rendererLossCount++;
    rendererState.phase = "lost";
    vrInspection?.stop("Renderer lost.");
    if(inspection?.touch)endTouchInspection(true);
    inspectionLock?.leave("previous-map");
    clearInspectionEntry();
    // Truthful message: recovery is automatic if the device returns, so never
    // demand a reload. The snapshot proves nothing changed across the loss.
    const report = describeDeviceLoss(currentPreservedState());
    pendingLossSnapshot = report.snapshot;
    rendererState.error = report.message;
    if (report.pauseRendering && app) app.autoRender = false;
    fail(rendererState.error);
    showRendererActions();
  });
  device.on("devicerestored", () => {
    debugLog.record("renderer-restored");
    rendererState.phase = "ready";
    rendererState.error = "";
    errorText = "";
    $("error").hidden = true;
    if (app) app.autoRender = true;
    // Rebuild renderer-owned resources in the documented order. Textures keep
    // their pixel arrays, so they can be re-uploaded rather than regenerated from
    // the SEED — recovery must never regenerate world truth.
    const rebuilt = rebuildRendererResources();
    if (pendingLossSnapshot) {
      const recovery = describeRecovery(pendingLossSnapshot, currentPreservedState(), rebuilt);
      lastRendererRecovery = recovery;
      lastRendererRecoveryAt = Date.now();
      pendingLossSnapshot = undefined;
      if (!recovery.ok) {
        // Say so plainly instead of pretending recovery was clean.
        showCampaignNotice(recovery.message);
      }
    }
  });
  // Full native resolution; the update loop steps it down only if the frame rate cannot keep up.
  device.maxPixelRatio = fixedGraphicsRatio(graphicsPreferences.quality, devicePixelRatio) ?? (devicePixelRatio || 1);
  // GPU profiling is opt-in for real measurement only; it may add GPU overhead.
  const profileGpu = new URLSearchParams(window.location.search).has("profile-gpu");
  if (profileGpu && device.gpuProfiler) device.gpuProfiler.enabled = true;
  const options = new pc.AppOptions();
  options.graphicsDevice = device;
  if(rendererState.immersiveVrSupport)options.xr=pc.XrManager;
  options.componentSystems = [
    pc.RenderComponentSystem,
    pc.CameraComponentSystem,
    pc.LightComponentSystem,
    pc.AnimComponentSystem,
  ];
  options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler, pc.AnimClipHandler];
  app = new pc.AppBase(canvas);
  app.init(options);
  const characterVisuals = await loadDefaultCharacter(app);
  characterVisualsRefresh = () => characterVisuals.refreshTextures();
  if(phoneInspectionSupported)document.body.classList.add("phone-world-viewport");
  else app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.scene.ambientLight = new pc.Color(0.4, 0.46, 0.41);
  camera = new pc.Entity("Atlas camera");
  camera.addComponent("camera", {
    projection: pc.PROJECTION_ORTHOGRAPHIC,
    clearColor: FLAT_BACKDROP,
    nearClip: 0.1,
    farClip: 22000,
  });
  app.root.addChild(camera);
  flatRoot = new pc.Entity("Flat world");
  app.root.addChild(flatRoot);
  let smokeScene: ReturnType<typeof createChimneySmokeScene>|undefined, smokeRequested=false,
    smokeMouths:readonly ChimneyMouth[]=[],lastSmokeSelection=-1;
  let eagleScene: ReturnType<typeof createHighlandEagleScene> | undefined;
  let eagleAuthority: ReturnType<typeof resolveFixedNativeAtlasEagle> = null;
  let eagleRequested = false;
  const eagleAtlasProof=selectedEagleCertificate(WORLD_SEED);
  let eagleNativeSupportMatch: boolean | null = null, eagleSupportReplyRevision=0;
  const {x:crowCenterX,z:crowCenterZ}=lonLatToSource(crowAtlasProof.center.lon,crowAtlasProof.center.lat);
  let crowScene: ReturnType<typeof import("./conifer-crow-scene.ts").createConiferCrowScene> | undefined;
  let crowAuthority: ReturnType<typeof import("./conifer-crow-atlas.ts").resolveConiferCrowAtlas> = null, crowRequested=false;
  const crowReceipts = WORLD_SEED===crowAtlasProof.seed?createCrowReceiptTracker(crowAtlasProof.receiptHash,async bytes=>{
    const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    return Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("");
  }):null;
  const wildlifeReaction=createWildlifePlayerProximity(()=>{
    debugLog.record("wildlife-wolf-contact");
    const text="A wild wolf lunges at you!",previous=inspectionHint?.textContent??"",session=inspection;
    showInspectionHint(text);
    setTimeout(()=>{if(inspection===session&&inspectionHint?.textContent===text)showInspectionHint(previous===text?"":previous);},1200);
  });
  const animalSceneAttention=createSceneAnimalAttention(),dogBarkAudio=createDogBarkAudio();
  let attentionRosterAt=-Infinity,attentionRosterOwner:InspectionSession|undefined;
  const raisedDogSupport=createInstalledRaisedDogSupport();
  const patrolSupport=new WeakMap<DogPresentationLane,{session:InspectionSession;serials:string;at:number;clear:boolean}>();
  const unlockDogBark=(event:Event)=>{void dogBarkAudio.unlock(event);};
  window.addEventListener("pointerdown",unlockDogBark,true);
  window.addEventListener("keydown",unlockDogBark,true);
  app.once("destroy",()=>{window.removeEventListener("pointerdown",unlockDogBark,true);window.removeEventListener("keydown",unlockDogBark,true);dogBarkAudio.dispose();});
  let rabbitScene: Awaited<ReturnType<typeof createRabbitScene>> | undefined;
  let rabbitSceneRequested = false;
  let duckScene: ReturnType<typeof createWildDuckScene> | undefined;
  let duckSceneRequested = false;
  let pigeonScene: ReturnType<typeof createPigeonScene> | undefined;
  let pigeonSceneRequested = false;
  let gazelleScene: ReturnType<typeof import("./gazelle-scene.ts").createGazelleScene> | undefined;
  let gazelleSceneRequested = false;
  let dogScene:ReturnType<typeof import("./domestic-dog-scene.ts").createDomesticDogScene>|undefined;
  let dogSceneRequested=false;
  const emptyDogRoutes=[] as const;
  let frogScene: ReturnType<typeof createWildFrogScene> | undefined;
  let frogSceneRequested = false;
  globe = new GlobeView(app);
  // Allocate after the engine reserves World/Depth/Skybox/UI layer IDs.
  coarseTerrainLayer = new pc.Layer({name:"Coarse terrain background"});
  coverageTerrainLayer = new pc.Layer({name:"Current view terrain coverage"});
  app.scene.layers.insertOpaque(coarseTerrainLayer, 2);
  app.scene.layers.insertOpaque(coverageTerrainLayer, 3);
  camera.camera!.layers = [globe.starLayer.id, globe.surfaceLayer.id, coarseTerrainLayer.id, coverageTerrainLayer.id, ...camera.camera!.layers];
  const nightStars=createNightStarScene(app,WORLD_SEED);
  const reducedStarMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
  camera.camera!.layers=[nightStars.layer.id,...camera.camera!.layers];
  const localStreetlamps=createStreetlampLocalScene(app,camera.camera!,(x,z)=>visibleSurfaceElevation(finalSurfaceAt(x,z)));
  let lampOwners=new Set<string>(), lampPatched=new Set<NonNullable<CachedTile["streetlampPools"]>>();
  function updateLocalStreetlamps(focus:{x:number;z:number}|undefined,opacity:number){
    if(!focus&&!lampOwners.size)return;
    const owners=new Map<NonNullable<CachedTile["streetlampPools"]>,readonly StreetlampPoolAnchor[]>();
    const available:StreetlampPoolAnchor[]=[];
    if(focus)for(const k of new Set([...activeKeys,...(lodTransition?.oldKeys??[])])){
      const entry=tileCache.get(k);
      if(!entry?.entity.enabled||!entry.streetlampPools)continue;
      owners.set(entry.streetlampPools,entry.streetlampPools.anchors);
      available.push(...entry.streetlampPools.anchors);
    }
    const lamps=localLampCandidates(available,focus,lampOwners), wanted=new Set(lamps.map(a=>a.code));
    const reset=lampPatched;
    lampPatched=new Set();
    for(const [entry,anchors] of owners){
      const key=anchors.filter(a=>wanted.has(a.code)).map(a=>a.code).join("|");
      if(key)lampPatched.add(entry);
      reset.delete(entry);
      // The stock pool isn't drawn underneath a selected real receiver.
      if(key===entry.localKey)continue;
      entry.localKey=key;
      const indices=unownedPoolIndices(entry.geometry,entry.anchors,wanted);
      if(entry.instance)entry.instance.visible=indices.length>0;
      if(indices.length){entry.mesh.setIndices(indices);entry.mesh.update(pc.PRIMITIVE_TRIANGLES);}
    }
    for(const entry of reset){
      // An evicted tile's VB/IB already belongs to destruction, not a late reset.
      if(!entry.instance?.node?.parent)continue;
      entry.localKey="";
      entry.mesh.setIndices(entry.geometry);entry.mesh.update(pc.PRIMITIVE_TRIANGLES);
      entry.instance.visible=true;
    }
    lampOwners=wanted;
    localStreetlamps.update(lamps,renderFrame,opacity);
  }

  const sunGlare=createFpsSunGlareScene(app,camera);
  const mapShadowNormalOffset = .15;
  // At FPS scale the inherited map bias displaces the receiver by 2.29 m,
  // erasing most of a human-scale cast shadow. Use a physical 12 cm offset.
  const fpsShadowNormalOffset = elevationToRenderY(.12);
  const sun = new pc.Entity("Late afternoon sun");
  sun.addComponent("light", {
    type: "directional",
    color: new pc.Color(1, 0.94, 0.84),
    intensity: 0.9,
    castShadows: true,
    shadowResolution: 2048,
    shadowDistance: 420,
    shadowBias: 0.3,
    normalOffsetBias: mapShadowNormalOffset,
  });
  sun.setEulerAngles(48, -28, 0);
  app.root.addChild(sun);
  sunLight = sun.light!;
  /**
   * Local-time lighting: the light, ambient, terrain tint and backdrop follow the local clock of the
   * place at the map focus. Adjacent local zones and frame transitions blend; globe and flat terrain share the same displayed tint.
   */
  let lastDaylightLabel = "", lastLocalDateLabel = "";
  const celestialSeed=nearSkySeedPhase(WORLD_SEED);
  let fpsCaster=nearSkyCelestial(0,celestialSeed);
  let grassMoon:readonly [number,number,number]=[0,0,0];
  const applyDaylight = (tick:number,dt:number) => {
    const focusLon=flatToLonLat(view.x,view.z).lon,second=localSecondOfDay(tick,focusLon),
      phase=daylightAt(second).phase,label=`GMT+${timeZoneOffsetHours(focusLon)} · ${phase}`,
      dateLabel=clock.labelForLocalTick(tick,focusLon);
    if(dateLabel!==lastLocalDateLabel){setText($("fantasy-time"),dateLabel);lastLocalDateLabel=dateLabel;}
    if(label!==lastDaylightLabel){$("local-time").textContent=label;lastDaylightLabel=label;}
    targetDaylight=daylightAtLongitude(tick,focusLon);
    const light=displayedDaylight=advanceDaylight(displayedDaylight,targetDaylight,dt),hadGlow=eveningGlow>GLOW_VISIBILITY_EPSILON;
    const continuousScale=canonicalFootprintForHalfHeight(view.halfHeight)/CANONICAL_PLANET_DIAMETER*10000;
    eveningGlow=eveningLightWeight(light.daylight)*closeLightingWeight(continuousScale);
    const glowOpacity=Math.pow(eveningGlow,2.2);
    if(nightGlowMaterial){nightGlowMaterial.opacity=glowOpacity;nightGlowMaterial.update();}
    if(lampPoolMaterial){lampPoolMaterial.opacity=.45*glowOpacity;lampPoolMaterial.update();}
    if(hadGlow!==(eveningGlow>GLOW_VISIBILITY_EPSILON))setLayers();
    const fpsFocus=inspection&&projectionTransition<=.001&&inspectionViewPoint(inspection.frame,inspection.pose);
    updateLocalStreetlamps(!deepSurfacePaused&&fpsFocus&&hadGlow&&glowOpacity>.1?fpsFocus:undefined,glowOpacity);

    if(fpsFocus){
      sun.light!.normalOffsetBias=fpsShadowNormalOffset;
      fpsCaster=nearSkyCelestial(localSecondOfDay(tick,flatToLonLat(fpsFocus.x,fpsFocus.z).lon),celestialSeed);
      const moon=fpsCaster.kind==="moon";
      sun.light!.color.set(...(moon?[.55,.66,1] as const:light.sunColor));
      sun.light!.intensity=fpsCaster.strength*(moon ? .22 : light.sunIntensity);
      sun.setEulerAngles(fpsCaster.pitchDeg,fpsCaster.yawDeg,0);
    }else{
      sun.light!.normalOffsetBias=mapShadowNormalOffset;
      sun.light!.color.set(...light.sunColor);
      sun.light!.intensity=light.sunIntensity;
      sun.setEulerAngles(light.sunPitch,light.sunYaw,0);
    }
    // Past the connected entrance hall, the existing physical underground
    // pause authority excludes outdoor presentation. Do not illuminate the
    // windowless interior with an unshadowed local-time sun.
    const deepEnclosed=Boolean(fpsFocus&&deepSurfacePaused);
    sun.light!.intensity=enclosedSunIntensity(deepEnclosed,sun.light!.intensity);
    characterVisuals.setLighting(sun.up, light.terrainTint);
    worldMaterial?.setParameter("wsMetalEnabled",fpsFocus?1:0);
    foliageCardMaterial?.setParameter("wsMetalEnabled",fpsFocus?1:0);
    // A directional light shines along its -Y axis, so its +Y axis points at the sun.
    const towardsSun=sun.up;sunDirUniform[0]=towardsSun.x;sunDirUniform[1]=towardsSun.y;sunDirUniform[2]=towardsSun.z;
    const exposure = fpsNightExposure(Boolean(fpsFocus), light.daylight, fpsCaster, sun.light!.intensity);
    grassMoon=exposure.moon;
    const roadNormalWeight = roadNormalDirectWeight(Boolean(fpsFocus), sun.light!.intensity);
    const rockNormalWeight = rockNormalDirectWeight(Boolean(fpsFocus), sun.light!.intensity);
    for(const material of [terrainMaterial,forestTerrainMaterial,midForestTerrainMaterial,coarseTerrainMaterial]) {
      material?.setParameter("sdMoonGroundRGB", exposure.moon);
      material?.setParameter("sdSunDir",sunDirUniform);
      material?.setParameter("sdRoadDirectWeight",roadNormalWeight);
      material?.setParameter("sdRockDirectWeight",rockNormalWeight);
      material?.setParameter("sdSunDaylight",light.daylight);
      // The map keeps its own directional light. FPS water gets only the active caster.
      material?.setParameter("sdWaterCaster", fpsFocus ? fpsCaster.strength : -1);
      // The visible FPS caster and material light share this direction.
      material?.setParameter("sdShadowStrength",0.45*Math.min(1,Math.max(0,(towardsSun.y-0.02)/0.25))*Math.min(1,sun.light!.intensity/0.6));
    }
    // Moving water ripples (presentation time, wrapped to keep shader precision).
    const rippleTime=(performance.now()/1000)%600;
    if(!deepSurfacePaused)for(const material of [worldMaterial,foliageCardMaterial,terrainMaterial,forestTerrainMaterial,midForestTerrainMaterial,coarseTerrainMaterial]) material?.setParameter("sdTime",rippleTime);
    app.scene.ambientLight.set(...enclosedAmbient(deepEnclosed,light.ambient,exposure.floor));
    flatBackdrop.set(...light.sky,1);
    daylightTintUniform.set([light.terrainTint[0] * exposure.floor,light.terrainTint[1] * exposure.floor,light.terrainTint[2] * exposure.floor]);
    for(const material of [terrainMaterial,forestTerrainMaterial,midForestTerrainMaterial,coarseTerrainMaterial]) material?.setParameter("surfaceDaylightTint",daylightTintUniform);
    globe?.setDaylightTint(light.terrainTint);
  };
  const makeWorldMaterial = (withOutdoorDetail=true) => {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(1, 1, 1);
    m.diffuseVertexColor = true;
    (m as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
    m.specular = new pc.Color(0.04, 0.04, 0.04);
    m.shininess = 4;
    m.cull = pc.CULLFACE_NONE;
    if(withOutdoorDetail)installLitSurfaceDetail(m);
    return m;
  };
  const material = (worldMaterial = makeWorldMaterial());
  if(inspectionDetail)installNativeMasonryBounce(material);
  material.update();
  // Authored home panel identities take priority over outdoor colour heuristics.
  // Keep the old plain underground template isolated: cave baked channels do
  // not share the opaque home material flags or procedural response.
  if(inspectionDetail){
    homeInteriorSurfaceMaterial=makeWorldMaterial();
    installLodCoverage(homeInteriorSurfaceMaterial,"lit",false,true);
    homeInteriorSurfaceMaterial.name="Authored residence procedural surfaces";
    homeInteriorSurfaceMaterial.setParameter("sdTime",0);
    installResidenceBounce(homeInteriorSurfaceMaterial);
    homeInteriorSurfaceMaterial.update();
    residenceInteriorMaterial=makeWorldMaterial(false);
    residenceInteriorMaterial.update();
    mossCaveMaterial=makeWorldMaterial(false);
    installMossCaveMaterial(mossCaveMaterial);
    mossCaveMaterial.update();
  }
  foliageCardMaterial = createFoliageCardMaterial(app.graphicsDevice,material);
  // The near woodland leaf cards on the map carry the same per-vertex breeze
  // weight as the crowns: clone the alpha-tested card material so the opacity map,
  // cutoff and chunks are shared, then add the sway vertex chunk. FPS cards keep
  // the untouched material (their geometry has no sway channel).
  woodlandCardMaterial = foliageCardMaterial.clone();
  installFoliageSway(woodlandCardMaterial);
  woodlandCardMaterial.update();
  {
    animatedLeafyCardMaterial=foliageCardMaterial.clone();
    installLitSurfaceDetail(animatedLeafyCardMaterial);
    installFpsLeafyWind(app.graphicsDevice,animatedLeafyCardMaterial);
  }
  // Same configuration, plus the canopy breeze. Built from the same factory rather
  // than cloned, so every lit shader chunk is certainly present. Not an extra draw
  // pass: each tile still submits exactly the meshes it did before.
  foliageMaterial = makeWorldMaterial();
  installFoliageSway(foliageMaterial);
  foliageMaterial.update();
  const makeGlowMaterial = (pool:boolean) => {
    const glow = new pc.StandardMaterial();
    glow.diffuse = new pc.Color(0, 0, 0);
    glow.emissive = new pc.Color(1, 1, 1);
    glow.emissiveVertexColor = true;
    (glow as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma = true;
    glow.useLighting = false; glow.useSkybox = false; glow.useFog = false; glow.useTonemap = false;
    glow.cull = pc.CULLFACE_NONE;
    glow.blendType = pc.BLEND_ADDITIVEALPHA; glow.depthWrite = false; glow.opacity = 0;
    glow.name = pool ? "Fading lantern light pools" : "Fading window and lantern glow";
    installLodCoverage(glow); glow.update(); return glow;
  };
  nightGlowMaterial = makeGlowMaterial(false);
  lampPoolMaterial = makeGlowMaterial(true);
  residenceGlassMaterial=new pc.StandardMaterial();
  residenceGlassMaterial.diffuse.set(.67,.83,.89);
  residenceGlassMaterial.opacity=.18;
  residenceGlassMaterial.blendType=pc.BLEND_NORMAL;
  residenceGlassMaterial.depthWrite=false;
  residenceGlassMaterial.cull=pc.CULLFACE_NONE;
  residenceGlassMaterial.update();
  terrainMaterial = createTerrainMaterial(globe.surface);
  installFungalGroundTerrain(terrainMaterial);
  forestTerrainMaterial = createTerrainMaterial(globe.surface, true);
  midForestTerrainMaterial = createTerrainMaterial(globe.surface, true);
  coarseTerrainMaterial = createTerrainMaterial(globe.surface,false,true);
  // The world-wide emergency mesh is coverage behind detailed patches. Its
  // interpolated height must never occlude prepared ground while jobs run.
  coarseTerrainMaterial.depthWrite = false;
  coarseTerrainMaterial.depthTest = false;
  coarseTerrainMaterial.update();
  // Preserve only original, still-legal stationary cutouts while an
  // overlapping new camera query streams its first real residents.
  // Worker completion always replaces these temporary previous-view facts.
  const stationaryForView = (previous: ResidentQueryJob & ResidentQueryResult, next: ResidentQuery): Resident[] =>
    residentStationaryPartialCarryover(previous, next, (resident, originalTick, nextTick) => {
      const place = residentPlacesById.get(resident.settlement);
      if (!place) return false;
      const actualTick = Math.max(nextTick, simulation.tick);
      return residentStationaryWithinActivity(resident,
        localDayIndex(originalTick, place.canonicalPosition.lon),
        localDayIndex(actualTick, place.canonicalPosition.lon),
        localSecondOfDay(actualTick, place.canonicalPosition.lon));
    });
  workerStartedAt=performance.now();
  // The first worker starts alone so the first screen loads as fast as with a single worker; the
  // rest of the pool starts once it is ready, instead of all competing for the CPU at start-up.
  const verifiedClockWorkers = new Set<Worker>();
  const startWorker = () => {
    const worker = new Worker(new URL("./tile-worker.ts", import.meta.url), { type: "module", name: workerNameForActiveCampaign() });
    workers.push(worker);
    worker.onmessage = (event) => {
      if (event.data.kind === "worker-seed") {
        workerSeeds.set(`tile-${workers.indexOf(worker)}`, event.data.seed);
        if (event.data.seed !== WORLD_SEED || event.data.epochMs !== ACTIVE_EPOCH_MS || event.data.explicitEpoch !== true) {
          fail("World worker campaign seed or clock origin differs from this page");worker.terminate();return;
        }
        workerClockOrigins.set(`tile-${workers.indexOf(worker)}`,event.data.epochMs);
        verifiedClockWorkers.add(worker);
        return;
      }
      if(event.data.ready){
        if(!verifiedClockWorkers.has(worker)){fail("World worker advertised readiness without matching campaign origin");worker.terminate();return;}
        if(++readyWorkers===1){
          workerStartupMs=performance.now()-workerStartedAt;
          for (let index = 1; index < generationWorkers; index++) startWorker();
        }
        idleWorkers.push(worker);
        return;
      }
      if(event.data.kind==="wolf-authority"){
        if(wolfAuthorityWorker!==worker)return;
        wolfAuthorityWorker=undefined;inFlight--;idleWorkers.push(worker);
        const claimed=workerSeeds.get(`tile-${workers.indexOf(worker)}`);
        wolfGame?.acceptAuthority(event.data,typeof claimed==="string"?claimed:undefined);
        return;
      }
      if (event.data.kind === "resident-started") {
        residentPhaseTimings.recordStartNotice(event.data.mainSentEpochMs,
          performance.timeOrigin + performance.now());
        return; // Does not free a worker, accept an actor or mutate a batch.
      }
      if (event.data.kind === "resident-first-fact") {
        const batch = residentBatches.get(event.data.id);
        // Preview does not make this worker idle or finish a shard. Final
        // actor membership and all streaming admission remain unchanged.
        if (batch && !$("travel-panel").hidden && !batch.completed.has(event.data.shard) &&
            batch.assignments.get(workers.indexOf(worker))===event.data.shard &&
            residentQueries.acceptsPreview(event.data.id, effectiveTick(Date.now())) &&
            residentBatchAuthorityCurrent(batch,event.data.shard,event.data.authorityUsed===true)) {
          const first = simulation.projectResidentView([event.data.resident as Resident], batch.job.tick, batch.job);
          if (first.length) {
            simulation.acceptResidentQuery(first, {
              settlements: 1, candidateResidents: 1, evaluatedResidents: 1, returnedResidents: first.length,
            });
            // Inspector-valid indoor facts are not drawable street actors.
            if (batch.job.actors && first.some(resident => resident.grounded && !resident.indoors) &&
                firstResidentFactMs === null && firstResidentQueryOfferedAt !== null)
              firstResidentFactMs = performance.now() - firstResidentQueryOfferedAt;
          }
        }
        return;
      }
      if (event.data.kind === "resident-progress") {
        const batch = residentBatches.get(event.data.id), prior = residentQueries.latest;
        const retained = batch && prior && prior.id !== event.data.id
          ? stationaryForView(prior, batch.job) : [];
        if (batch&&batch.assignments.get(workers.indexOf(worker))===event.data.shard&&
            residentQueries.acceptsPreview(event.data.id,effectiveTick(Date.now()))&&
            residentBatchAuthorityCurrent(batch,event.data.shard,event.data.authorityUsed===true)&&
            residentQueries.appendPartial(event.data.id, event.data.residents as Resident[],
            effectiveTick(Date.now()), retained)) {
          if (firstResidentFactMs === null && firstResidentQueryOfferedAt !== null)
            firstResidentFactMs = performance.now() - firstResidentQueryOfferedAt;
          residentResultReady();
        }
        return; // A partial batch never releases the busy worker.
      }
      if (event.data.kind === "residents") {
        idleWorkers.push(worker);
        if (event.data.error) { fail(`Resident query failed: ${event.data.error}`); return; }
        residentPhaseTimings.recordTransport(event.data.residentTiming, performance.timeOrigin + performance.now());
        const wasWarm = warmedResidentWorkers.has(workers.indexOf(worker));
        warmedResidentWorkers.add(workers.indexOf(worker));
        const residentBatch = residentBatches.get(event.data.id);
        if (residentBatch && !residentBatch.completed.has(event.data.shard)&&
          residentBatch.assignments.get(workers.indexOf(worker))===event.data.shard) {
          residentBatch.completed.add(event.data.shard);
          if(residentQueries.acceptsPreview(event.data.id,effectiveTick(Date.now()))&&
             residentBatchAuthorityCurrent(residentBatch,event.data.shard,event.data.authorityUsed===true))
            residentBatch.results.push(event.data);
          if (residentBatch.completed.size === residentBatch.count) {
            const current=residentQueries.acceptsPreview(event.data.id,effectiveTick(Date.now()))&&
              residentBatch.results.length===residentBatch.count&&
              [...residentBatch.policyShards].every(shard=>residentBatchAuthorityCurrent(residentBatch,shard,true));
            if(!current){
              residentBatches.delete(residentBatch.job.id);
              if(residentBatch.authorityRejected)residentQueries.rejectAuthority(residentBatch.job.id);
              else residentQueries.discard(residentBatch.job.id);
              residentPhaseTimings.complete(event.data.id,false,performance.now(),event.data.residentTiming,wasWarm);
              residentResultReady();return;
            }
            const merged = mergeResidentQueries(residentBatch.results,
              residentBatch.job.actors ? Infinity : residentBatch.job.limit,
              resident => residentOrder.get(resident.settlement)!(resident.index));
            residentBatches.delete(residentBatch.job.id);
            const accepted = residentQueries.complete(event.data.id, merged, effectiveTick(Date.now()));
            const answeredAt = performance.now();
            residentPhaseTimings.complete(event.data.id, accepted, answeredAt, event.data.residentTiming, wasWarm);
            if (accepted) {
              // Completion cannot masquerade as first on-canvas street actor
              // when this original resident batch contains only indoor facts.
              if (residentBatch.job.actors &&
                  merged.residents.some(resident => resident.grounded && !resident.indoors) &&
                  firstResidentFactMs === null && firstResidentQueryOfferedAt !== null)
                firstResidentFactMs = answeredAt - firstResidentQueryOfferedAt;
              residentResultReady();
            }
          }
        }
        return;
      }
      inFlight--;
      idleWorkers.push(worker);
      lastGenerationTiming=event.data.timing||{};
      workerGenerationSamples.record(event.data.timing?.totalMs);
      workerPhaseSamples.record(event.data.kind, event.data.timing);
      continuityBytesByWorker.set(worker, event.data.continuity?.cpuBytesEstimated || 0);
      continuityWorkerBytes = [...continuityBytesByWorker.values()].reduce((sum, bytes) => sum + bytes, 0);
      continuityWorkerState = event.data.continuity;
      const workerSeed=workerSeeds.get(`tile-${workers.indexOf(worker)}`);
      const provenance=typeof workerSeed==="string"?workerSeed:undefined;
      const currentWolfWork=wolfWork;
      if(currentWolfWork&&(currentWolfWork.worker===worker||currentWolfWork.worker===null&&currentWolfWork.lease.job.tile.key===event.data.jobKey)){
        wolfWork=undefined;
        const accepted=wolfGame?.receive(currentWolfWork.lease.ticket,event.data,performance.now(),provenance);
        if(currentWolfWork.worker && (event.data.error||event.data.jobKey!==currentWolfWork.lease.job.tile.key||
          !wanted.some(t=>t.key===event.data.jobKey))){
          if(accepted==="partial"||accepted==="complete")
            retainWolfPrepared({...event.data,workerSeed:provenance},currentWolfWork.lease.revision.worldEpoch);
          pending.delete(currentWolfWork.lease.job.tile.key);
          return; // Off-camera evidence is not a GPU upload or an ordinary display failure.
        }
      }
      if (event.data.error) {
        pending.delete(event.data.jobKey);
        fail(`Tile generation failed: ${event.data.error}`);
        return;
      }
      if(eagleAtlasProof&&event.data.kind==="detail"&&event.data.tile?.key===eagleAtlasProof.supportTile){
        const revision=++eagleSupportReplyRevision, local=
          "browserSupportHash" in eagleAtlasProof && provenance!==WORLD_SEED ? null :
          eagleSupportCertificateBytes(event.data,eagleAtlasProof);
        eagleNativeSupportMatch=null;
        if(!local||!globalThis.crypto?.subtle)eagleNativeSupportMatch=false;
        else{
          void crypto.subtle.digest("SHA-256",local).then(hash=>{
            if(revision===eagleSupportReplyRevision)eagleNativeSupportMatch=
              eagleSupportHashMatches(eagleAtlasProof,Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""));
          }).catch(()=>{if(revision===eagleSupportReplyRevision)eagleNativeSupportMatch=false;});
        }
      }
      if(event.data.kind==="detail"&&typeof event.data.jobKey==="string"&&crowReceipts?.observes(event.data.jobKey))
        crowReceipts.observe(event.data.jobKey,event.data,provenance===WORLD_SEED);
      if(event.data.dogSurvey){
        const {dogSurvey,...nativeTile}=event.data;
        if(nativeTile.kind==="detail"&&nativeTile.jobKey===dogSurvey.tile?.key)dogGameFeed?.accept(dogSurvey);
        uploads.push({...nativeTile,workerSeed:provenance});
      }else uploads.push({...event.data,workerSeed:provenance});
    };
    worker.onerror = (event) =>
      fail(`World worker could not start: ${event.message}`);
  };
  startWorker();
  setupControls();
  if(rendererState.immersiveVrSupport){
    vrInspection=mountVrInspection(app,camera,{
      native:()=>inspection,
      gameplayReady:gameplayCanUse,
      canEnter:()=>gameplayCanUse()&&!!inspection?.pose.grounded&&inspectionAtLimit()&&ready&&rendererState.phase==="ready"&&!tvEnabled&&
        document.pointerLockElement!==canvas&&!document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])'),
      prepare:()=>{
        if(!gameplayCanUse()||tvEnabled||rendererState.phase!=="ready")return false;
        if(inspection)return !!inspection.pose.grounded;
        navigate(view.x,view.z,MIN_HALF_HEIGHT);
        inspectionDetail??=createInspectionDetailCache();vrPreparationRequested=true;inspectionEntryRetryAt=0;selectionDirty=true;updateCamera();return true;
      },
      beforeStart(){pressed.clear();inspectionInput.clear();touchInspectionHud?.clear();touchInspectionHud?.show(false);tvRemote.clear();},
      afterExit(){pressed.clear();inspectionInput.clear();touchInspectionHud?.clear();touchInspectionHud?.show(gameplayCanUse()&&!!inspection?.touch&&!tvEnabled);if(rendererState.phase==="ready")updateCamera();},
      nativeAnchor(pose){const p=inspectionViewPoint(inspection!.frame,pose);return renderFrame.sourceToRender(p.x,p.z,pose.feet.y);},
      farM:()=>graphicsPreferences.distanceM,rendererAvailable:()=>rendererState.phase==="ready",canPushProp:()=>!!currentVrPropPilot(),
    });
    app.once("destroy",()=>vrInspection?.dispose());
  }
  startupInspectionPending=!!inspectionDetail;
  // Bounded, same-browser profile history: no cross-device prediction, no
  // fabricated calibration, failed or hidden-session measurement.
  startupTimingProfile=currentStartupTimingProfile();
  if(startupHistoryComparable)
    try{const history=readComparableStartupHistory(localStorage.getItem(STARTUP_HISTORY_KEY),startupTimingProfile);startupProgress.setHistory(history.samples,history.basis);}catch{/* UI-only */}
  if(startupInspectionPending){
    view.halfHeight=MIN_HALF_HEIGHT;
    touchInspectionRequested=phoneInspectionSupported||tvEnabled;
  }
  updateCamera();
  simulation.setFocus(villages[0]);
  simulation.advance(effectiveTick(Date.now()));
  if(campaignIdentity&&villages[0]){
    const campaign=campaignIdentity,origin={x:villages[0].x,z:villages[0].z};
    const boot=()=>{void import("./wolf-game-boot.ts").then(({startCampaignWolves})=>{
      wolfGame=startCampaignWolves({app,parent:flatRoot,frame:renderFrame,campaign,origin});
    }).catch(error=>console.warn("Wild wolf authority could not start",error))};
    // The origin input above is a campaign's world anchor, not the current viewport.
    if(typeof requestIdleCallback==="function")requestIdleCallback(boot,{timeout:2000});
    else setTimeout(boot,60);
  }
  // Saved history consists only of SEED identities, absolute ticks and edges.
  // Never hydrate a serialized actor position or validated boolean. Replay
  // runs full character/route/surface decisions; corrupted history is ignored.
  //
  // The campaign journal is the ONE durable authority for approved changes
  // (WP-S010-008-003). It is campaign-scoped, content-addressed and checksummed,
  // so an interrupted write can be completed but a forged or duplicated entry
  // cannot be applied twice.
  const journalCampaign = campaignIdentity?.seed===WORLD_SEED?campaignIdentity:undefined;
  const journalCampaignId = journalCampaign?.id ?? "no-campaign";
  const journalStorage = (() => {
    try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
  })();
  let loadedVisits: readonly unknown[] = [];
  let legacyJourneyAbsenceVerified=false;
  /** True when every stored event arrived by migration, so rejection can discard it. */
  let journalIsLegacyImport = false;
  let journalPendingPromotion=false,journalStorageTrusted=false,journalWritable=false;
  if (journalStorage&&journalCampaign) {
    // Load without writing. A pending accepted receipt is promoted only after
    // native route replay and at the evidence-safe durable boundary.
    const loaded = loadJournal(journalStorage, journalCampaignId,true);
    if (loaded.journal) {
      campaignJournal = loaded.journal;
      journalPendingPromotion=loaded.pendingPromotion===true;
      journalStorageTrusted=!loaded.problem;
      journalStatus={saved:journalStorageTrusted&&!journalPendingPromotion,
        ...(loaded.problem?{problem:loaded.problem}:{}),...(loaded.recovered?{recovered:loaded.recovered}:{})};
      // Migrate the pre-journal blob exactly once, so an existing player keeps
      // their journeys instead of silently losing them. It is NOT promoted yet:
      // Simulation must revalidate the replay first, otherwise a fabricated blob
      // would be laundered into authoritative storage.
      if (journalStorageTrusted&&campaignJournal.events.length === 0) {
        try {
          const legacyRaw = journalStorage.getItem(LEGACY_SITE_VISITS_KEY);
          legacyJourneyAbsenceVerified=legacyRaw===null;
          if (legacyRaw && legacyRaw.length <= 24_576) {
            const imported = importLegacySiteVisits(campaignJournal, JSON.parse(legacyRaw));
            if (imported.imported > 0) {
              campaignJournal = imported.journal;
              journalIsLegacyImport = true;
              journalStatus={saved:false};
            }
          }
        } catch { /* an unreadable legacy blob is left untouched, never guessed at */ }
      }
      loadedVisits = projectSiteVisits(campaignJournal);
      journalWritable=journalStorageTrusted&&!journalIsLegacyImport&&!journalPendingPromotion&&loadedVisits.length===0;
    } else {
      journalStatus = { saved: false, problem: loaded.problem };
    }
  } else {
    journalStatus={saved:false,problem:"No matching durable campaign is available; this session will not be remembered."};
  }
  // A history that cannot be trusted is reported in the existing alert box, so a
  // rejected or unreadable save never looks like a saved campaign.
  if (journalStatus.problem) showCampaignNotice(journalStatus.problem);
  let pendingSiteVisitHistory: unknown;
  let residentJourneyProvenanceRestored=journalWritable&&journalStorageTrusted&&journalStatus.saved&&
    (campaignJournal.events.length>0||legacyJourneyAbsenceVerified);
  if (loadedVisits.length) {
    pendingSiteVisitHistory = {
      version: 1, seed: WORLD_SEED, foundation: WORLD_FOUNDATION_VERSION, visits: loadedVisits,
    };
  }
  /**
   * Persists whatever Simulation has just approved. Recording the same approved
   * change again adds nothing, so a reload or a repeat caller cannot move an
   * actor or an item twice. A failed commit is reported, never glossed over.
   */
  const commitAcceptedJournal=() => {
    if(!journalStorage||!journalCampaign||campaignIdentity?.id!==journalCampaign.id||
      campaignIdentity.seed!==journalCampaign.seed||!journalStorageTrusted)
      return {saved:false,problem:"No matching writable campaign history is available."};
    let committed:ReturnType<typeof commitJournal>|undefined;
    const write=runEvidenceSafeSave(evidenceClock,()=>{
      committed=commitJournal(journalStorage,campaignJournal);
      return committed.ok?(committed.unchanged?"unchanged":"saved"):"refused";
    });
    evidenceClock=write.state;
    return write.result==="blocked"?{saved:false,problem:"Evidence-clock changes are session-only."}:
      committed?.ok?{saved:true}:{saved:false,problem:committed?.ok===false?committed.reason:"The campaign change could not be saved."};
  };
  const saveSiteVisits=(code:string,accepted:boolean):string|undefined=>{
    if(!accepted)return;
    if(!journalCampaign||!journalWritable||campaignIdentity?.id!==journalCampaign.id||campaignIdentity.seed!==journalCampaign.seed){
      const problem="The journey is session-only; no matching writable campaign history is available.";
      journalStatus={saved:false,problem};return problem;
    }
    const recorded=recordAcceptedSiteVisit(campaignJournal,journalCampaign,code,simulation.savedSiteVisitHistory(),accepted);
    if(recorded.skipped){
      const problem="The journey was accepted but its persistence receipt was rejected.";
      journalStatus={saved:false,problem};return problem;
    }
    if(!recorded.added)return;
    campaignJournal=recorded.journal;
    journalStatus=commitAcceptedJournal();
    if(!journalStatus.saved)return journalStatus.problem??"The journey could not be saved.";
  };
  /**
   * Household belongings live in one validated inventory record. SEED decides
   * the items; only an accepted, Simulation-checked hand-over changes a holder,
   * and the journal replays exactly once so a reload cannot move an item twice.
   */
  const inventorySaveKey = campaignIdentity
    ? inventoryStorageKey(campaignIdentity.id)
    : legacyInventoryKey(WORLD_SEED);
  let inventory: InventoryState = emptyInventory();
  try {
    let raw = localStorage.getItem(inventorySaveKey);
    // One-time move of the pre-campaign per-seed record into the campaign that
    // first loads it; the old key is removed so a later campaign starts empty.
    if (raw === null && campaignIdentity) {
      const legacyKey = legacyInventoryKey(WORLD_SEED);
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw !== null && parseInventory(legacyRaw)) {
        localStorage.setItem(inventorySaveKey, legacyRaw);
        localStorage.removeItem(legacyKey);
        raw = legacyRaw;
      }
    }
    inventory = parseInventory(raw) ?? emptyInventory();
  } catch { /* storage may be disabled; the session still works in memory */ }
  const saveInventory = () => {
    try { localStorage.setItem(inventorySaveKey, serializeInventory(inventory)); }
    catch { /* session-only when storage is unavailable; never a false claim */ }
  };
  const holderItems = (code: string) =>
    itemsHeldBy(inventory, code, seededItems(code).map((item) => item.code));
  setBelongingsReader((code) => holderItems(code).map((item) => ({ name: item.name, category: item.category })));
  const updateWilderness = createWildernessOverlay(site=>{centreOn(site.x,site.z,12);showWildernessPopup(site);});  // Unlike the old DOM ring, this one shares the actual world depth buffer.
  // A guard behind a real parapet cannot acquire a floating ring on its roof.
  const ring = residentFootRingGeometry();
  const footRingMesh = new pc.Mesh(app.graphicsDevice);
  footRingMesh.setPositions(ring.positions);
  footRingMesh.setNormals(ring.normals);
  footRingMesh.setIndices(ring.indices);
  footRingMesh.update(pc.PRIMITIVE_TRIANGLES);
  const footRingMaterial = new pc.StandardMaterial();
  footRingMaterial.name = "SEED resident foot selection · world depth";
  // Gold is visible on unlit WebGPU/WebGL2 meshes even without an emissive map.
  footRingMaterial.diffuse.set(1, 0.82, 0.48);
  footRingMaterial.emissive.set(1, 0.82, 0.48);
  footRingMaterial.useLighting = false;
  footRingMaterial.useTonemap = false;
  footRingMaterial.useFog = false;
  footRingMaterial.useSkybox = false;
  footRingMaterial.depthTest = true;
  footRingMaterial.depthWrite = false;
  // The ring must draw AFTER opaque ground rather than disappearing beneath
  // later terrain draws: depth-write disabled alone does not move an opaque
  // MeshInstance into the transparent forward pass. Keep full opacity and
  // actual scene-depth occlusion by roofs, walls and cliff faces.
  footRingMaterial.blendType = pc.BLEND_NORMAL;
  footRingMaterial.opacity = 1;
  footRingMaterial.cull = pc.CULLFACE_NONE;
  footRingMaterial.update();
  // The original real selected-foot screenshots proved the ordinary
  // depth-tested MeshInstance was visible and actual GPU resident taps worked.
  // Turning off MeshInstance.pick made that gold halo disappear from the
  // ORIGINAL PR #802 WebGL2 landscape and portrait screenshots despite
  // read-only state reporting its mesh as present. Preserve scene rendering;
  // never treat a read-only mesh-visible flag as proof of visible pixels.
  const selectedFootRing = new pc.Entity("Selected resident · depth-tested ground ring");
  selectedFootRing.addComponent("render", {
    meshInstances: [new pc.MeshInstance(footRingMesh, footRingMaterial)],
    castShadows: false, receiveShadows: false,
  });
  flatRoot.addChild(selectedFootRing);
  selectedFootRing.enabled = false;
  const actors: pc.Entity[] = [];
  // An independently managed, at-most-one owner visual. It never enters the
  // exterior pool, terrain rebase, motion, picking or chatter path.
  const homeResidentPresentation=createHomeResidentPresentation();
  let homeResidentActor:pc.Entity|undefined,homeResidentCode="",homeResidentEvidence:ReturnType<typeof homeResidentPresentation.resolve>;
  const homeFootRender=new pc.Vec3();
  function syncHomeResident(){
    homeResidentEvidence=undefined;
    updateHomeResident();
    if(!homeResidentEvidence&&homeResidentActor?.enabled)homeResidentActor.enabled=false;
  }
  function updateHomeResident(){
    const v=inspection,d=residenceDraw,o=residenceOpenDraw,actorCode=getProtagonistCode(),owner=d&&tileCache.get(d.key),packet=d?.homeResidentPacket;
    if(!ready||!v?.pose.grounded||!d?.entity.enabled||!o||o.debugOnly||o.frame!==v.frame||!owner?.entity.enabled||
       owner.serial!==d.serial||owner.kind!=="detail"||owner.workerSeed!==WORLD_SEED||!inspectionDetail?.get(d.key,d.serial)||o.serial!==d.serial||o.key!==d.key||o.id!==d.id||!packet||
       projectionTransition>.001||caveDraw?.open||!actorCode||
       (residentFocusPreview&&simulation.carriesResidentFocusWalk(actorCode))||!d.dressingStream?.groundFixtureRows)return;
    const source=owner.residenceInteriorSources?.find(s=>s.interiorId===d.id);
    if(!source||source.ownerId!==actorCode)return;
    const access=residenceCameraAccess(source);
    if(!access.ok||access.scope!=="camera-only"||access.actor!==actorCode)return;
    const feet=inspectionViewPoint(v.frame,v.pose),local=d.placement.fromWorld({...feet,y:v.pose.feet.y});
    if(local.inwardM<=.28||local.inwardM>=d.room[3]||Math.abs(local.aboveFloorM)>.3)return;
    const room=homeResidentCameraRoom(packet,local),rows=room&&d.dressingStream.groundFixtureRows(room.key);if(!room||!rows)return;
    // Bounded actual current prop roster; fail closed between async mount and
    // readiness, and for fracture debris whose full solid extent isn't known.
    const dynamic:DressingVolume[]=[];
    if(d.physicsProps?.length){
      const pilot=activePropsPilot;
      if(!pilot||pilot.id!==d.id||pilot.serial!==d.serial||pilot.pilot.visual.size!==d.physicsProps.length)return;
      for(const p of pilot.pilot.visual.values()){
        if(p.damage==="broken")return;
        const [x,y,z]=p.centreM,r=Math.hypot(p.radiusM,.44);
        dynamic.push({x0:x-r,x1:x+r,y0:y-r,y1:y+r,z0:z-r,z1:z+r});
      }
    }
    const active=actors.filter(a=>a.enabled),stamp={tileKey:d.key,serial:d.serial,seed:WORLD_SEED,interiorId:d.id};
    const result=homeResidentPresentation.resolve({stamp,opened:{tileKey:o.key,serial:o.serial,seed:owner.workerSeed,interiorId:o.id},
      source,packet,tile:owner.tile,current:true,cameraOnly:true,actorCode,tick:simulation.tick,camera:local,roomKey:room.key,
      receipt:simulation.homeIndoorPresentationByCode(actorCode).receipt,rows,dynamic,
      streetCodes:active.map(a=>actorResidents.get(a)?.code??"")});
    if(!result||!camera.camera)return;
    const {resident,world}=result,height=characterHeightM(CHARACTER_TYPES[resident.character]||CHARACTER_TYPES.default,resident.appearance.silhouette);
    const p=renderFrame.sourceToRender(world.x,world.z,world.y);
    homeFootRender.set(p.x,p.y,p.z);
    // The real current room, certified resident, fixture roster and nearby
    // body support already bound this single actor. Use the shared renderer's
    // frustum/depth culling rather than a separate estimated head projection
    // before the real 2D mesh even exists. Looking away never changes occupancy.
    if(!homeResidentActor){homeResidentActor=characterVisuals.create();flatRoot.addChild(homeResidentActor);}
    const entity=homeResidentActor;
    if(homeResidentCode!==resident.code){
      homeResidentCode=resident.code;
      const scale=elevationToRenderY(height/DEFAULT_CHARACTER_HEIGHT_M);
      entity.setLocalScale(scale,scale,scale);
      characterVisuals.palette(entity,resident.variant);
      void characterVisuals.character(entity,resident.character,resident.code);
    }
    characterVisuals.move(entity,result.pose.phase==="arrived"||result.pose.phase==="scheduled"?0:.55,0,result.pose.phase==="departing"?1:-1);
    entity.setLocalPosition(homeFootRender);entity.enabled=true;characterVisuals.face(entity,camera,true);
    homeResidentEvidence=result;
  }

  const selectedResidentMarker = $("selected-resident-marker"),
    selectedResidentName = $("selected-resident-name"),
    selectedResidentWorld = new pc.Vec3(), selectedResidentScreen = new pc.Vec3(),
    selectedResidentGround = new pc.Vec3(), selectedResidentGroundScreen = new pc.Vec3();
  const selectedHomeDoorMarker = $("selected-home-door-marker"),
    selectedHomeDoorWorld = new pc.Vec3(), selectedHomeDoorScreen = new pc.Vec3();
  let markedResidentCode = "", markedResidentTransform = "", markedDoorTransform = "";
  let selectedDoorPoint: { x: number; z: number; y: number } | undefined;
  // Real canvas picking and S006 evidence must see the same genuinely drawable
  // 2D/3D model that fallback uses: honor imported ancestors, mesh visibility,
  // actual PlayCanvas blend opacity and valid geometry, not just component count.
  const drawableResidentMeshes = (actor: pc.Entity) => characterDrawableMeshes(
    actor.findComponents("render") as pc.RenderComponent[], pc.BLEND_NONE,
  );
  const hasResidentMesh = (actor: pc.Entity) => drawableResidentMeshes(actor).length > 0;
  const actorViewPoint = new pc.Vec3(), actorPaintedHead = new pc.Vec3();
  function residentInFrontOfCamera(actor: pc.Entity): boolean {
    const eye = camera.camera!.viewMatrix;
    const feetDepth = eye.transformPoint(actor.getPosition(), actorViewPoint).z;
    characterVisuals.headPoint(actor, actorPaintedHead);
    const headDepth = eye.transformPoint(actorPaintedHead, actorViewPoint).z;
    return residentActorInFront(feetDepth, headDepth);
  }
  pickResidentAt = (clientX: number, clientY: number) => {
    const pickStarted = performance.now();
    // Project each real painted cutout (with the existing accessible padding).
    // Compare the tapped station along each painted 3D cutout when targets
    // overlap; a pitched head and feet need not share the midpoint's depth.
    const rect = canvas.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top,
      lens = camera.camera!, feet = new pc.Vec3(), head = new pc.Vec3(),
      paintedHeadWorld = new pc.Vec3(), paintedTapWorld = new pc.Vec3();
    let best: Resident | undefined;
    let bestHit: { code: string; distance: number; viewDepth: number } | undefined;
    for (const actor of actors) {
      const resident = actorResidents.get(actor);
      if (!actor.enabled || !resident || !hasResidentMesh(actor) || !residentInFrontOfCamera(actor)) continue;
      // The visible authored illustration is pitched toward the camera.
      // Picking its imaginary vertical body misses the actual painted figure.
      lens.worldToScreen(actor.getPosition(), feet);
      characterVisuals.headPoint(actor, paintedHeadWorld);
      lens.worldToScreen(paintedHeadWorld, head);
      const distance = residentActorPickDistance(x, y, feet, head);
      if (distance === null) continue;
      const fraction = residentActorPaintedTapFraction(x, y, feet, head);
      if (fraction === null) continue;
      paintedTapWorld.lerp(actor.getPosition(), paintedHeadWorld, fraction);
      const viewDepth = lens.viewMatrix.transformPoint(paintedTapWorld, actorViewPoint).z;
      const hit = { code: resident.code, distance, viewDepth };
      if (residentActorPickPrefersFront(hit, bestHit)) { best = resident; bestHit = hit; }
    }
    residentPickSamples.record(performance.now() - pickStarted);
    return best;
  };
  // The CPU body projection is the responsive 44px candidate filter only.
  // The final 3D hit must also survive the real scene's depth buffer.
  // Reuse one on-demand GPU picker; no per-frame picking or actor truth changes.
  // An actual roof triangle, not merely an alpha-masked cutout picker ID,
  // owns a tap on an opaque foreground surface. Intersect only enabled,
  // camera-ray-overlapping structural meshes. Chatter optionally includes the
  // rendered ground, for a handful of memoized candidates per scan.
  const solidWorldBlocksTap = (cx: number, cy: number, actorDepth: number, lens: pc.CameraComponent, includeTerrain = false) => {
    const start = lens.screenToWorld(cx, cy, lens.nearClip);
    const far = lens.screenToWorld(cx, cy, lens.farClip);
    const viewStart = lens.viewMatrix.transformPoint(start, new pc.Vec3()).z;
    const viewFar = lens.viewMatrix.transformPoint(far, new pc.Vec3()).z;
    const fraction = (actorDepth - viewStart) / (viewFar - viewStart);
    // Real screenshot_tool.py probe data only, never a picking decision or
    // per-frame analysis. Distinguish missed mesh, ray and depth cutoff.
    const probe = new URLSearchParams(location.search).has("resident-route-probes");
    const diagnostic = { tap: [cx, cy], actorDepth, viewStart, viewFar, fraction,
      structuralMeshes: 0, broadPhaseHits: 0, triangleCount: 0,
      fullRayIntersections: 0, beforeActorIntersections: 0 };
    const finish = (blocked: boolean) => {
      if (probe) (window as Window & { __wp353Ray?: unknown }).__wp353Ray = { ...diagnostic, blocked };
      return blocked;
    };
    if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) return finish(false);
    const end = new pc.Vec3().lerp(start, far, fraction);
    const ray = new pc.Ray(start, far.clone().sub(start).normalize());
    const segmentLength = start.distance(end), aabbEntry = new pc.Vec3();
    for (const entry of tileCache.values()) {
      if (!entry.entity.enabled) continue;
      for (const child of entry.entity.children as pc.Entity[]) {
        if (!child.enabled || (child.name !== "structures" && child.name !== "detail" &&
            child.name !== "closeDetail" && !(includeTerrain && child.name === "terrain"))) continue;
        for (const meshInstance of child.render?.meshInstances ?? []) {
          diagnostic.structuralMeshes++;
          if (includeTerrain) {
            if (!meshInstance.aabb.containsPoint(start) &&
                (!meshInstance.aabb.intersectsRay(ray, aabbEntry) || aabbEntry.distance(start) > segmentLength)) continue;
          } else if (!meshInstance.aabb.intersectsRay(ray)) continue;
          diagnostic.broadPhaseHits++;
          const inverse = meshInstance.node.getWorldTransform().clone().invert();
          const localStart = inverse.transformPoint(start, new pc.Vec3());
          const localEnd = inverse.transformPoint(end, new pc.Vec3());
          const mesh = meshInstance.mesh;
          if (!mesh) continue;
          const positions: number[] = [], indices: number[] = [];
          mesh.getPositions(positions);
          mesh.getIndices(indices);
          diagnostic.triangleCount += indices.length / 3;
          if (probe && structuralMeshBlocksSegment(
            localStart, inverse.transformPoint(far, new pc.Vec3()), positions, indices))
            diagnostic.fullRayIntersections++;
          if (structuralMeshBlocksSegment(localStart, localEnd, positions, indices)) {
            diagnostic.beforeActorIntersections++;
            return finish(true);
          }
        }
      }
    }
    return finish(false);
  };
  let residentDepthPicker: pc.Picker | undefined;
  let pickerLossRevision = -1, pickerWidth = 0, pickerHeight = 0;
  let pendingResidentPick: Promise<void> = Promise.resolve();
  verifyResidentAtTap = (resident, clientX, clientY, strictBodyPixel=false) => {
    const generation = residentPickGeneration;
    const lens = camera.camera!, rect = canvas.getBoundingClientRect();
    const actor = actors.find(candidate => candidate.enabled &&
      actorResidents.get(candidate)?.code === resident.code && hasResidentMesh(candidate));
    if (!actor || !residentInFrontOfCamera(actor) || !rect.width || !rect.height ||
        clientX < rect.left || clientY < rect.top ||
        clientX >= rect.right || clientY >= rect.bottom) return Promise.resolve(false);
    const feet = actor.getPosition().clone(), headWorld = new pc.Vec3(),
      head = new pc.Vec3(), footScreen = new pc.Vec3(), tapped = new pc.Vec3(),
      eyePoint = new pc.Vec3();
    characterVisuals.headPoint(actor, headWorld);
    lens.worldToScreen(feet, footScreen);
    lens.worldToScreen(headWorld, head);
    const fraction = residentActorPaintedTapFraction(
      clientX - rect.left, clientY - rect.top, footScreen, head);
    if (fraction === null) return Promise.resolve(false);
    tapped.lerp(feet, headWorld, fraction);
    const actorDepth = lens.viewMatrix.transformPoint(tapped, eyePoint).z;
    // The projected tap plane can sit in front of a wall whose solid roof
    // hides the character's physical feet. Trace to the farther real foot
    // depth as well; on a genuinely visible head pixel no roof is in the ray.
    const feetDepth = lens.viewMatrix.transformPoint(feet, eyePoint).z;
    const occlusionReachDepth = residentOcclusionReachDepth(actorDepth, feetDepth);
    const scenePose = () =>
      `${view.x}/${view.z}/${view.halfHeight}/${view.yaw}/${projectionTransition}/${bridgeInspectionAngle}`;
    const poseAtTap = scenePose(), modelHeight = feet.distance(headWorld);
    const readDepth = async (): Promise<boolean> => {
      if (generation !== residentPickGeneration || scenePose() !== poseAtTap ||
          !actor.enabled || actorResidents.get(actor)?.code !== resident.code ||
          actor.getPosition().distance(feet) > modelHeight * .5 ||
          lens !== camera.camera) return false;
      try {
        // The normal scene renders its actual triangle geometry with depth
        // testing. Use it directly for exact structural occlusion before any
        // potentially missing GPU picker samples. This is not an actor hitbox.
        if (solidWorldBlocksTap(clientX - rect.left, clientY - rect.top, occlusionReachDepth, lens))
          return false;
        // Half-resolution ID/depth targets stay bounded and are created only
        // on a real user interaction, not during rendering or worker streaming.
        const width = Math.max(1, Math.floor(rect.width * .5)),
          height = Math.max(1, Math.floor(rect.height * .5));
        if (pickerLossRevision !== rendererLossCount) {
          residentDepthPicker?.destroy();
          residentDepthPicker = undefined;
          pickerLossRevision = rendererLossCount;
          pickerWidth = pickerHeight = 0;
        }
        if (!residentDepthPicker) residentDepthPicker = new pc.Picker(app, width, height, true);
        if (pickerWidth !== width || pickerHeight !== height) {
          residentDepthPicker.resize(width, height);
          pickerWidth = width; pickerHeight = height;
        }
        residentDepthPicker.prepare(lens, app.scene);
        const px = Math.min(width - 1, Math.max(0, Math.floor((clientX - rect.left) * width / rect.width))),
          py = Math.min(height - 1, Math.max(0, Math.floor((clientY - rect.top) * height / rect.height))),
          halfTarget = Math.max(1, Math.round(22 * width / rect.width));
        const nearest = await residentDepthPicker.getWorldPointAsync(px, py);
        // A 44px area can contain the guard's visible head while the
        // *clicked pixel* belongs to a solid foreground roof. Check its own
        // ID before considering the padded actor search rectangle.
        const exactPixel = await residentDepthPicker.getSelectionAsync(px, py, 1, 1);
        const painted = strictBodyPixel?exactPixel:await residentDepthPicker.getSelectionAsync(
          Math.max(0, px - halfTarget), Math.max(0, py - halfTarget),
          2 * halfTarget + 1, 2 * halfTarget + 1);
        // A real hit must contain this resident's own drawn mesh ID. If it
        // does not, a second world-only GPU render/readback cannot turn this
        // tap into an accepted character selection. Skip that costly pass,
        // keeping the same conservative rejection and opaque-world rules.
        const selectedActorMeshes = drawableResidentMeshes(actor);
        if (!painted.some(mesh => mesh instanceof pc.MeshInstance && selectedActorMeshes.includes(mesh))) return false;
        // The first picker can give the nearby resident's transparent quad
        // the winning ID even at a wall-covered touch pixel. Render a second
        // on-demand pass with only the resident mesh IDs suppressed, so the
        // actual opaque world surface competes without the character.
        // This changes picker eligibility, never scene visibility or truth.
        const hiddenFromPicker: { mesh: pc.MeshInstance; pick: boolean }[] = [];
        let worldOnly: pc.Vec3 | null = null;
        let opaqueWorldAtPixel = false;
        try {
          for (const candidate of actors) {
            if (!candidate.enabled) continue;
            for (const mesh of drawableResidentMeshes(candidate)) {
              hiddenFromPicker.push({ mesh, pick: mesh.pick });
              mesh.pick = false;
            }
          }
          residentDepthPicker.prepare(lens, app.scene);
          // WebGPU can finish this pick/readback asynchronously after prepare.
          // Keep resident IDs excluded until its actual world-only sample is
          // obtained, not merely until the pass was submitted; WebGL2 may
          // finish synchronously. The normal scene draw is not controlled by
          // MeshInstance.pick, and the finally block restores every flag.
          worldOnly = await residentDepthPicker.getWorldPointAsync(px, py);
          // A real roof can have a valid pick ID even where the GPU depth
          // readback is empty. Only solid 3D structure/detail layers veto
          // that missing-depth case; terrain behind a visible resident does not.
          const worldPixel = await residentDepthPicker.getSelectionAsync(px, py, 1, 1);
          // An exact solid roof/wall ID in the first pass also owns the
          // clicked pixel even when its depth reads behind the projected
          // padded resident body. The 44px candidate is not a see-through
          // permission; empty ground pixels retain accessible padding.
          const isOpaqueStructure = (mesh: object) => mesh instanceof pc.MeshInstance &&
            (mesh.node?.name === "structures" || mesh.node?.name === "detail" ||
             mesh.node?.name === "closeDetail");
          opaqueWorldAtPixel = worldPixel.some(isOpaqueStructure) ||
            exactPixel.some(isOpaqueStructure);
        } finally {
          for (const { mesh, pick } of hiddenFromPicker) mesh.pick = pick;
        }
        if (generation !== residentPickGeneration || scenePose() !== poseAtTap ||
            !actor.enabled || actorResidents.get(actor)?.code !== resident.code ||
            actor.getPosition().distance(feet) > modelHeight * .5 ||
            lens !== camera.camera) return false;
        const foregroundDepth = nearest
          ? lens.viewMatrix.transformPoint(nearest, eyePoint).z : null;
        const worldDepth = worldOnly
          ? lens.viewMatrix.transformPoint(worldOnly, eyePoint).z : null;
        return residentGpuHitAllows(actorDepth, foregroundDepth,
          drawableResidentMeshes(actor), painted, exactPixel, worldDepth, opaqueWorldAtPixel,strictBodyPixel);
      } catch {
        // A lost/unsupported picker never makes a hidden character selectable;
        // the live renderer can recover and recreate these disposable buffers.
        try { residentDepthPicker?.destroy(); } catch { /* lost device */ }
        residentDepthPicker = undefined;
        pickerWidth = pickerHeight = 0;
        return false;
      }
    };
    // One reusable GPU buffer must not be prepared while an earlier async
    // readback still owns it. New taps invalidate old results before display.
    const result = pendingResidentPick.then(readDepth, readDepth);
    pendingResidentPick = result.then(() => {}, () => {});
    return result;
  };
  // Direct nearby conversation (WP-S010-007-004). Existing GPU/structural
  // picker authority is reused unchanged, only on actual player actions.
  let directCode="",directPending=false,directDialog:ReturnType<typeof mountDirectResidentDialog>|undefined,nextDirectPrompt=0,displayedDirectCode="";
  // Same existing Conversation and catalog for the direct NPC panel and
  // existing ambient pair bubble. Content is a lazy local hashed chunk only
  // after actual nearby play; no cloud request or startup population work.
  let localCatalog:EncounterProvider|undefined,catalogLoading=false,
    invitationFrame:InvitationVerifiedFrame|undefined,invitationCurrent:{resident:Resident;tick:number}|undefined,
    displayedInviteKey="",nextNpcOfferAt=0,npcOfferInFlight=false,npcIgnoreInFlight=false,
    chatterPlayer:ChatterListener|undefined;
  const localReactionCooldown=new LocalReactionCooldown();
  let approachPending=false,nextApproachScan=0,lastApproachSignature:ResidentApproachSignature|undefined,
    verifiedApproach:{observation:ResidentApproachObservation;principalCode:string}|undefined,
    approachNotice:{observation:ResidentApproachObservation;place:Place;text:string;priorText:string;priorHidden:boolean;until:number}|undefined;
  const sharedEncounterProvider:EncounterProvider={questions:request=>localCatalog?.questions(request)??[],contextual:request=>localCatalog?.contextual?.(request)};
  function liveResidentFor(code:string,tick:number){
    if(invitationCurrent?.tick===tick&&invitationCurrent.resident.code===code)return invitationCurrent.resident;
    return tick===simulation.tick?simulation.projectedResidentByCode(code,tick):undefined;
  }
  const campaignInvitation=createCampaignPlayerInvitationAuthority({
    worldSeed:WORLD_SEED,activeCampaign:()=>campaignIdentity,persistedCampaign:()=>readCampaign().record,
    tick:()=>simulation.tick,nowMs:()=>performance.now(),resident:liveResidentFor,
    storage:()=>{try{return globalThis.localStorage;}catch{return undefined;}},frame:()=>invitationFrame,
    evidence:()=>evidenceClock,setEvidence:state=>{evidenceClock=state;}
  });
  function actualCurrentPlace(resident:Resident){
    const place=places.find(p=>p.id===resident.settlement);
    return place&&greatCircleDistance(resident.position,place.canonicalPosition)<=(place.kind==="city"?760:300)?place:undefined;
  }
  function peerFacts(resident:Resident){
    const facts=directFacts(resident),place=actualCurrentPlace(resident);
    return {...facts,characterCode:resident.code,placeKind:place?.kind??"wilds" as const,
      settlement:place?.name??"this area",region:place?countryOf(place):"these lands"};
  }
  function exactSpeaker(request:EncounterRequest){
    const r=liveResidentFor(request.speaker.code,simulation.tick);
    return r?.grounded&&!r.indoors?r:undefined;
  }
  function catalogBindings(request:EncounterRequest):Partial<Record<EncounterBinding,string>>{
    const r=exactSpeaker(request);if(!r)return {};
    const place=actualCurrentPlace(r),near=nearbyCriticalSites(r.x,r.z,metresToSource(150),2)
      .find(site=>greatCircleDistance(r.position,site.canonicalPosition)<=150);
    return {gameDate:clock.labelForLocalTick(simulation.tick,r.position.lon),...(place?{settlementName:place.name,placeName:place.name,
      ...(place.kind==="village"?{villageName:place.name}:{}),regionName:countryOf(place)}:{}),...(near?{nearbyPoiName:near.name}:{})};
  }
  function catalogAuthority(request:EncounterRequest,id:string){
    const r=exactSpeaker(request);if(!r)return false;
    if(id==="current-native-guard")return r.role==="guard"||r.role==="guard-officer";
    if(id==="actual-current-duty-area")return (r.role==="guard"||r.role==="guard-officer")&&r.activity==="guard"&&r.route===r.workplace;
    // No seller stock, price, access/danger fact or remembered relationship
    // is inferred from a role or a decorative stall.
    if(!["recognition-lookup-complete","actual-positive-relationship","recognized-exact-player-from-saved-campaign-relationship","actual-campaign-player-not-recognized"].includes(id))return false;
    const p=campaignInvitation.pairFor(r.code);if(!p||request.actorPrincipal?.code!==p.actor)return false;
    const state=campaignInvitation.authority.relation(p);
    if(id==="recognition-lookup-complete")return state.state!=="invalid";
    if(id==="actual-campaign-player-not-recognized")return state.state==="missing";
    return state.state==="present"&&state.value.score>0;
  }
  function catalogContextual(request:EncounterRequest):LocalGateReactionFacts|undefined{
    if(!gameplayCanUse()||document.hidden||evidenceTickPinned!==undefined||residenceOpenDraw||caveDraw?.open)return;
    const r=exactSpeaker(request),tick=simulation.tick,principal=campaignInvitation.principal();
    if(!r||!principal||r.role!=="guard")return;
    const place=actualCurrentPlace(r);if(!place||!residentAtAssignedGatePost(r,place,tick))return;
    const listenerCode=request.actorPrincipal?.code??request.listener?.code;
    if(!listenerCode||!localReactionCooldown.available(r.code,listenerCode,tick))return;
    if(request.actorPrincipal){
      const pair=campaignInvitation.pairFor(r.code),o=verifiedApproach?.observation;
      // Presentation-only receipt, never an invitation terminal approval.
      if(request.listener||!pair||listenerCode!==pair.actor||!o||verifiedApproach?.principalCode!==pair.actor||
         o.code!==r.code||o.tick!==tick||!residentApproachAdmitted(o)||!approachPlayable())return;
      const relation=campaignInvitation.authority.relation(pair);
      return {speakerCode:r.code,listenerCode,channel:"player",actualDuty:true,observed:true,relationship:relation.state==="present"?relation.value.score:undefined};
    }
    const other=liveResidentFor(listenerCode,tick),v=inspection;
    if(!other?.grounded||other.indoors||!v||!chatterPlayer||
       chatterPairMemo?.key!==[r.code,other.code].sort().join("|")||!chatterPairMemo.clear)return;
    const m=CANONICAL_METRES_PER_SOURCE_UNIT;
    // Reuse the already verified rendered pair; only its two actual actors
    // may pass current player reach and native chest-level sight.
    const observed=(resident:Resident)=>{
      const actor=actors.find(a=>a.enabled&&actorResidents.get(a)?.code===resident.code&&actorSources.has(a)&&hasResidentMesh(a));
      if(!actor||!residentInFrontOfCamera(actor))return false;
      const p=actor.getPosition(),point={x:p.x*m,y:p.y*m,z:p.z*m};
      if(!chatterListenerNear(point,chatterPlayer))return false;
      const source=renderFrame.renderToSource(p.x,p.z),inFrame=v.frame.sourceToRender(source.x,source.z);
      return v.native.clear({...v.pose.feet,y:v.pose.feet.y+1.2},{x:inFrame.x*m,y:point.y+1.2,z:inFrame.z*m},{radiusM:.035,heightM:.08})===true;
    };
    if(!observed(r)||!observed(other))return;
    const scope=invitationRelationScope({campaign:principal.campaign,seed:principal.seed,actor:other.code,resident:r.code,actorKind:"resident"});
    let relationship:number|undefined;
    if(scope)try{const relation=readWorldDelta(globalThis.localStorage,scope,invitationRelationCodec);if(relation.state==="present")relationship=relation.value.score;}catch{}
    return {speakerCode:r.code,listenerCode,channel:"resident",actualDuty:true,observed:true,relationship};
  }
  function ensureEncounterCatalog(){
    if(catalogLoading)return;catalogLoading=true;
    void import("./resident-dialogue-catalog.generated.ts").then(({residentDialoguePacks})=>{
      localCatalog=createLocalEncounterProvider(residentDialoguePacks,{bindings:catalogBindings,hasAuthority:catalogAuthority,contextual:catalogContextual});
    }).catch(error=>console.warn("Resident local conversation catalog unavailable",error));
  }
  const peerConversation=new Conversation({provider:sharedEncounterProvider,factsFor:peerFacts,
    authority:{...campaignInvitation.authority,relation:pair=>{
      const actual=campaignInvitation.authority.relation(pair);
      // An unavailable/corrupt relation may not be overwritten. A currently
      // verified conversation is still readable; commit uses native relation
      // directly and can refuse, which the existing dialog reports as unsaved.
      return actual.state==="invalid"?{state:"missing"}:actual;
    }}});
  function cancelNpcOffer(now=performance.now()){
    if(peerConversation.pendingNpcQuestion){peerConversation.cancelNpcQuestion(now);nextNpcOfferAt=Math.max(nextNpcOfferAt,now+45_000);}
    invitationFrame=undefined;invitationCurrent=undefined;displayedInviteKey="";
  }
  const directDoorPriority=()=>{
    const v=inspection;
    return Boolean(residenceDoorAction&&!residenceDoorAction.hidden||currentDoorLightSwitchOffer()||
      v&&(reachableInteriorDoor(v)||reachableResidenceDoor(v)||pendingResidenceDoor||pendingCaveDoor||
        !residenceOpenDraw&&!caveDraw?.open&&reachableCaveDoor(v,false)));
  };
  function currentDirectTarget(allowOwnDialog=false){
    const v=inspection,lens=camera.camera;
    if(!gameplayCanUse()||!v?.pose.grounded||!lens||vrInspection?.busy||deepSurfacePaused||
       projectionTransition>.001||document.hidden||!allowOwnDialog&&touchInspectionBlocked())return;
    const rect=canvas.getBoundingClientRect(),cx=rect.width*.5,cy=rect.height*.5,x=rect.left+cx,y=rect.top+cy;
    if(!rect.width||!rect.height||!allowOwnDialog&&document.elementFromPoint(x,y)!==canvas)return;
    const picked=pickResidentAt?.(x,y);if(!picked)return;
    const actor=actors.find(a=>a.enabled&&actorResidents.get(a)?.code===picked.code&&actorSources.has(a)&&hasResidentMesh(a));
    if(!actor||!residentInFrontOfCamera(actor))return;
    const current=simulation.projectedResidentByCode(picked.code);
    if(!current||!current.grounded||current.indoors)return;
    const m=CANONICAL_METRES_PER_SOURCE_UNIT,p=actor.getLocalPosition(),at=renderFrame.renderToSource(p.x,p.z),
      r=v.frame.sourceToRender(at.x,at.z),a=v.frame.sourceToRender(current.x,current.z);
    const rendered={x:r.x*m,y:p.y*m,z:r.z*m},authority={x:a.x*m,y:finalSurfaceAt(current.x,current.z).surfaceHeight,z:a.z*m};
    const near={current,code:picked.code,rendered,authority,camera:v.pose.feet,drawable:true,grounded:true,faced:true,
      nativeClear:true,structuralClear:true,selfCode:residentFocusPreview?getProtagonistCode():undefined};
    if(!directResidentPhysicalTarget(near))return;
    const head=new pc.Vec3(),footScreen=new pc.Vec3(),headScreen=new pc.Vec3(),tap=new pc.Vec3(),depthPoint=new pc.Vec3();
    const foot=actor.getPosition();characterVisuals.headPoint(actor,head);lens.worldToScreen(foot,footScreen);lens.worldToScreen(head,headScreen);
    const fraction=residentActorPaintedTapFraction(cx,cy,footScreen,headScreen);if(fraction===null)return;
    tap.lerp(foot,head,fraction);
    const depth=residentOcclusionReachDepth(lens.viewMatrix.transformPoint(tap,depthPoint).z,lens.viewMatrix.transformPoint(foot,depthPoint).z);
    const nativeClear=v.native.clear({...v.pose.feet,y:v.pose.feet.y+(v.pose.crouched?1.06:1.25)},
      {...rendered,y:rendered.y+1.25},{radiusM:.035,heightM:.08})===true;
    const structuralClear=nativeClear&&!solidWorldBlocksTap(cx,cy,depth,lens);
    if(!directResidentPhysicalTarget({...near,nativeClear,structuralClear}))return;
    return {resident:current,actor,v,pose:v.pose,x,y,rendered};
  }
  async function verifyDirectTarget(code:string,allowDialog=false){
    const before=currentDirectTarget(allowDialog);
    if(!before||before.resident.code!==code||!verifyResidentAtTap)return;
    const gen=++residentPickGeneration;
    if(!await verifyResidentAtTap(before.resident,before.x,before.y)||gen!==residentPickGeneration)return;
    const after=currentDirectTarget(allowDialog);
    if(!after||after.resident.code!==code||after.actor!==before.actor||after.v!==before.v||
       Math.hypot(after.pose.feet.x-before.pose.feet.x,after.pose.feet.y-before.pose.feet.y,after.pose.feet.z-before.pose.feet.z)>.10||
       Math.abs(Math.atan2(Math.sin(after.pose.yaw-before.pose.yaw),Math.cos(after.pose.yaw-before.pose.yaw)))>.035||
       Math.abs(after.pose.pitch-before.pose.pitch)>.035||
       Math.hypot(after.rendered.x-before.rendered.x,after.rendered.y-before.rendered.y,after.rendered.z-before.rendered.z)>.35)return;
    return after.resident;
  }
  function directFacts(resident:Resident):AdvisorFacts{
    const second=localSecondOfDay(simulation.tick,resident.position.lon),names=anchorNames(resident),place=places.find(p=>p.id===resident.settlement);
    const readable=(s:string)=>s.startsWith("ADVISOR-")||s.includes("/")?"":s.replaceAll("_"," ").replaceAll("-"," ");
    return {name:resident.name,role:String(resident.role),settlement:names.settlement??place?.name??"the settlement",
      homeName:names.home||"my house",workName:names.work||"my workplace",task:readable(resident.task??""),
      activity:readable(String(resident.activity)),activityKey:String(resident.activity),indoors:false,mood:resident.mood.label,moodValue:resident.mood.value,
      clockLabel:clockLabel(second),daylightPhase:daylightAt(second).phase,travelling:resident.travelProgress!==undefined,
      knownPlaces:place?[{id:place.id,name:place.name}]:[],knownPeople:[],
      hour:second/3600,region:countryOf(place),placeKind:place?.kind==="city"?"city":"village",ageGroup:resident.ageGroup,
      guardShift:resident.guardShift,personality:resident.traits.personality,day:localDayIndex(simulation.tick,resident.position.lon)};
  }
  function issueInvitationObservation(target:NonNullable<ReturnType<typeof currentDirectTarget>>,presentedKey:string|undefined,terminalVerified:boolean):InvitationObservation|undefined{
    if(residenceOpenDraw||caveDraw?.open||!gameplayCanUse()||document.hidden||evidenceTickPinned!==undefined)return;
    const tick=simulation.tick,now=performance.now(),r=target.resident,p=target.v.pose.feet;
    invitationCurrent={resident:r,tick};
    const pair=campaignInvitation.pairFor(r.code);if(!pair){invitationFrame=undefined;return;}
    const observation:InvitationObservation=Object.freeze({pair,tick,snapshotTick:tick,nowMs:now,sampleAtMs:now,
      playable:true,foreground:true,paused:false,rendered:true,visible:true,reachable:true,groundedPlayer:target.v.pose.grounded,
      distanceM:Math.hypot(p.x-target.rendered.x,p.y-target.rendered.y,p.z-target.rendered.z),levelGapM:p.y-target.rendered.y,presentedKey});
    invitationFrame=Object.freeze({observation,terminalVerified});return observation;
  }
  function acceptNpcConsequence(event:InvitationConsequence){
    nextNpcOfferAt=performance.now()+45_000;displayedInviteKey="";
    const before=campaignInvitation.authority.relation(event.pair),write=campaignInvitation.commit(event),
      after=write==="saved"?campaignInvitation.authority.relation(event.pair):undefined;
    const delta=after?.state==="present"&&before.state!=="invalid"?after.value.score-(before.state==="present"?before.value.score:0):undefined;
    invitationFrame=undefined;invitationCurrent=undefined;return {write,delta};
  }
  async function verifyNpcObservation(code:string,promptKey:string|undefined,allowDialog=false){
    const proved=await verifyDirectTarget(code,allowDialog),target=currentDirectTarget(allowDialog);
    if(!proved||!target||target.resident.code!==code||!gameplayCanUse()||directDoorPriority()&&!allowDialog)return;
    if(promptKey!==undefined&&(!peerConversation.pendingNpcQuestion||peerConversation.pendingNpcQuestion.promptKey!==promptKey||
      (allowDialog?directDialog?.shownPromptKey!==promptKey:displayedInviteKey!==promptKey||residentTalkAction?.hidden)))return;
    return issueInvitationObservation(target,promptKey,true);
  }
  closeDirectResidentTalk=()=>directDialog?.close();
  offerDirectResidentTalk=()=>{
    if(directPending||directDialog?.open||residenceDoorAction&&!residenceDoorAction.hidden)return false;
    const current=currentDirectTarget();if(!current||displayedDirectCode&&displayedDirectCode!==current.resident.code||directDoorPriority())return false;
    const code=current.resident.code;directPending=true;if(residentTalkAction)residentTalkAction.disabled=true;
    void verifyDirectTarget(code).then(resident=>{
      if(!resident||!gameplayCanUse()||directDoorPriority())return;
      directCode=resident.code;
      directDialog??=mountDirectResidentDialog({
        async readFacts(){const candidate=await verifyDirectTarget(directCode,true);return candidate?directFacts(candidate):undefined;},
        async readInvitationObservation(promptKey){return verifyNpcObservation(directCode,promptKey,true);},
        acceptInvitation:acceptNpcConsequence,
        beforeOpen(){pressed.clear();inspectionInput.clear();touchInspectionHud?.clear();tvRemote.clear();if(inspectionLock?.phase==="immersive")inspectionLock.pause();},
        afterClose(){cancelNpcOffer();directCode="";residentPickGeneration++;if(!gameplayCanUse()){if(inspectionLock?.phase==="paused")inspectionLock.leave("inspect-location");return;}canvas.focus({preventScroll:true});if(inspectionLock?.phase==="paused"&&!inspectionLock.resume())inspectionLock.leave("inspect-location");}
      });
      if(peerConversation.pendingNpcQuestion&&peerConversation.pendingNpcQuestion.pair.resident!==resident.code)cancelNpcOffer();
      directDialog.show(resident.name,peerConversation);
    }).catch(()=>{}).finally(()=>{directPending=false;if(residentTalkAction)residentTalkAction.disabled=false;});
    return true;
  };
  syncDirectResidentPrompt=()=>{
    const button=residentTalkAction;if(!button)return;
    if(directDialog?.open){
      button.hidden=true;displayedDirectCode="";
      // Keep exact same-speaker evidence current while the player reads the
      // existing modal. Input pause is not an ignored reply; never resolve a
      // timeout from this modal. Explicit clicks still run fresh GPU proof.
      const now=performance.now(),pending=peerConversation.pendingNpcQuestion;
      if(pending&&now>=nextDirectPrompt){
        nextDirectPrompt=now+200;const current=currentDirectTarget(true);
        const o=current&&current.resident.code===pending.pair.resident&&directDialog.shownPromptKey===pending.promptKey?
          issueInvitationObservation(current,pending.promptKey,false):undefined;
        if(o)peerConversation.observeNpcQuestion(o,false);else cancelNpcOffer(now);
      }
      return;
    }
    if(!gameplayCanUse()||!inspection||document.hidden||evidenceTickPinned!==undefined||residenceDoorAction&&!residenceDoorAction.hidden){
      // A pinned evidence clock can still use existing direct factual talk;
      // it cannot accrue an ignored-question penalty.
      cancelNpcOffer();button.hidden=true;displayedDirectCode="";
      if(evidenceTickPinned!==undefined&&gameplayCanUse()&&inspection&&!document.hidden){
        const now=performance.now();if(now<nextDirectPrompt)return;nextDirectPrompt=now+200;
        const target=currentDirectTarget();if(target&&!directDoorPriority()){displayedDirectCode=target.resident.code;button.hidden=false;button.disabled=directPending;button.textContent="Talk to "+target.resident.name+(inspection.touch?"":" (E)");}
      }
      return;
    }
    const now=performance.now();if(now<nextDirectPrompt)return;nextDirectPrompt=now+200;
    const target=currentDirectTarget();
    if(!target||directDoorPriority()){cancelNpcOffer(now);button.hidden=true;displayedDirectCode="";return;}
    if(peerConversation.pendingNpcQuestion?.pair.resident!==target.resident.code&&peerConversation.pendingNpcQuestion)cancelNpcOffer(now);
    const pending=peerConversation.pendingNpcQuestion;
    displayedDirectCode=target.resident.code;button.hidden=false;button.disabled=directPending;
    if(pending){
      const text=target.resident.name+" asks: "+pending.question.question+(inspection.touch?"":" (E to reply)");
      if(button.textContent!==text)button.textContent=text;
      // Presentation acknowledgment only after the actual visible button was
      // set in an earlier current frame. No ignored time while opening a
      // modal, a door interaction wins, or a GPU confirmation is outstanding.
      const shown=displayedInviteKey===pending.promptKey&&button.getClientRects().length>0&&!button.hidden?pending.promptKey:undefined;
      if(!directPending&&!npcIgnoreInFlight){
        const o=issueInvitationObservation(target,shown,false);
        if(!o){cancelNpcOffer(now);return;}
        peerConversation.observeNpcQuestion(o,false);
        const current=peerConversation.pendingNpcQuestion;
        if(current&&current.noticedMs>=INVITATION_OBSERVED_MS&&shown===current.promptKey){
          npcIgnoreInFlight=true;const key=current.promptKey,code=current.pair.resident;
          void verifyNpcObservation(code,key).then(verified=>{
            if(!verified||directDialog?.open||directPending){if(!directDialog?.open)cancelNpcOffer();return;}
            const event=peerConversation.observeNpcQuestion(verified,true);
            if(event){const written=acceptNpcConsequence(event);
              button.textContent=(event.reactionText??target.resident.name+" leaves the question unanswered.")+
                (written.write==="saved"?(written.delta===undefined?" (conversation saved)":written.delta?" ("+(written.delta>0?"+":"")+written.delta+" relationship)":" (relationship unchanged)"):" (conversation only)");
              nextDirectPrompt=performance.now()+1800;
            }
          }).catch(()=>cancelNpcOffer()).finally(()=>{npcIgnoreInFlight=false;});
        }
      }
      displayedInviteKey=peerConversation.pendingNpcQuestion?.promptKey??"";
      return;
    }
    displayedInviteKey="";const text="Talk to "+target.resident.name+(inspection.touch?"":" (E)");
    if(button.textContent!==text)button.textContent=text;
    ensureEncounterCatalog();
    if(!localCatalog||directPending||approachPending||approachNotice||npcOfferInFlight||npcIgnoreInFlight||now<nextNpcOfferAt||residenceOpenDraw||caveDraw?.open||
      Math.hypot(target.pose.feet.x-target.rendered.x,target.pose.feet.y-target.rendered.y,target.pose.feet.z-target.rendered.z)>INVITATION_REACH_M||!campaignInvitation.principal())return;
    // A real nearby gate guard gets the approach presentation admission
    // before an optional generic question. Explicit E remains independent.
    const principal=campaignInvitation.principal(),place=target.resident.role==="guard"?actualCurrentPlace(target.resident):undefined;
    if(approachPlayable()&&principal&&place&&residentAtAssignedGatePost(target.resident,place,simulation.tick)&&
      localReactionCooldown.available(target.resident.code,principal.code,simulation.tick)&&lastApproachSignature?.code!==target.resident.code)return;
    // At most one bounded GPU-initial admission, never a whole-population
    // scan and never an every-frame player-visible promise.
    npcOfferInFlight=true;nextNpcOfferAt=now+45_000;const code=target.resident.code;
    void verifyNpcObservation(code,undefined).then(o=>{
      if(o&&!directPending&&!directDialog?.open&&displayedDirectCode===code&&!approachPending&&!approachNotice)peerConversation.offerNpcQuestion(o);
    }).catch(()=>{}).finally(()=>{npcOfferInFlight=false;});
  };
  function approachPlayable(){
    return !!(gameplayCanUse()&&inspection?.pose.grounded&&(inspection.touch||inspectionLock?.phase==="immersive")&&
      !document.hidden&&evidenceTickPinned===undefined&&!residenceOpenDraw&&!caveDraw?.open&&!vrInspection?.busy&&
      !deepSurfacePaused&&!touchInspectionBlocked()&&projectionTransition<=.001&&coverageComplete&&!lodTransition&&
      !directDialog?.open&&!directPending);
  }
  function approachSignature(actor:pc.Entity):ResidentApproachSignature|undefined{
    const v=inspection,r=actorResidents.get(actor);if(!v||!r||!actor.enabled||!actorSources.has(actor)||!hasResidentMesh(actor))return;
    const m=CANONICAL_METRES_PER_SOURCE_UNIT,p=actor.getPosition(),source=renderFrame.renderToSource(p.x,p.z),
      at=v.frame.sourceToRender(source.x,source.z);
    return {code:r.code,actor,session:v,camera:{...v.pose.feet},rendered:{x:at.x*m,y:p.y*m,z:at.z*m},
      yaw:v.pose.yaw,pitch:v.pose.pitch,rendererRevision:rendererLossCount};
  }
  function approachObservation(actor:pc.Entity,now:number):ResidentApproachObservation|undefined{
    const v=inspection,signature=approachSignature(actor),lens=camera.camera;
    if(!v||!signature||!lens||!approachPlayable()||directDoorPriority()||!residentInFrontOfCamera(actor))return;
    const tick=simulation.tick,current=simulation.projectedResidentByCode(signature.code,tick),
      place=current&&actualCurrentPlace(current);
    if(!current||!place||!residentAtAssignedGatePost(current,place,tick))return;
    const m=CANONICAL_METRES_PER_SOURCE_UNIT,a=v.frame.sourceToRender(current.x,current.z),
      authority={x:a.x*m,y:finalSurfaceAt(current.x,current.z).surfaceHeight,z:a.z*m};
    const rect=canvas.getBoundingClientRect(),head=new pc.Vec3(),middle=new pc.Vec3(),screen=new pc.Vec3(),headScreen=new pc.Vec3(),eye=new pc.Vec3(),
      feet=actor.getPosition();
    characterVisuals.headPoint(actor,head);middle.lerp(feet,head,.5);
    lens.worldToScreen(middle,screen);lens.worldToScreen(head,headScreen);
    const pixel={x:rect.left+screen.x,y:rect.top+screen.y};
    // Same real painted body projection used by the existing keyboard picker.
    // Head-only visibility is insufficient, as in the existing ambient pair.
    const onCanvas=(p:pc.Vec3)=>p.x>=12&&p.y>=12&&p.x<=rect.width-12&&p.y<=rect.height-12&&
      document.elementFromPoint(rect.left+p.x,rect.top+p.y)===canvas;
    const bodyVisible=onCanvas(screen)&&onCanvas(headScreen)&&pickResidentAt?.(pixel.x,pixel.y)?.code===current.code;
    if(!bodyVisible)return;
    const footDepth=lens.viewMatrix.transformPoint(feet,eye).z;
    const structuralClear=!solidWorldBlocksTap(screen.x,screen.y,
      residentOcclusionReachDepth(lens.viewMatrix.transformPoint(middle,eye).z,footDepth),lens,true)&&
      !solidWorldBlocksTap(headScreen.x,headScreen.y,lens.viewMatrix.transformPoint(head,eye).z,lens,true);
    const nativeClear=structuralClear&&v.native.clear({...v.pose.feet,y:v.pose.feet.y+(v.pose.crouched?1.06:1.25)},
      {...signature.rendered,y:signature.rendered.y+1.25},{radiusM:.035,heightM:.08})===true;
    const observation:ResidentApproachObservation={...signature,current,tick,atMs:now,pixel,authority,duty:true,drawable:true,
      grounded:v.pose.grounded,bodyVisible,structuralClear,nativeClear,selfCode:residentFocusPreview?getProtagonistCode():undefined};
    return residentApproachAdmitted(observation)?observation:undefined;
  }
  function finishApproachNotice(){
    const notice=approachNotice;approachNotice=undefined;
    if(notice&&inspectionHint?.textContent===notice.text){
      inspectionHint.textContent=notice.priorText;inspectionHint.hidden=notice.priorHidden;
    }
  }
  function syncApproachReaction(now:number,visibleActors:readonly (readonly [pc.Entity,unknown])[]){
    if(!approachNotice&&!approachPending&&now<nextApproachScan)return;
    if(!approachPlayable()){
      finishApproachNotice();lastApproachSignature=undefined;return;
    }
    if(approachNotice){
      const o=approachNotice.observation,actor=o.actor as pc.Entity,signature=approachSignature(actor);
      const current=signature&&simulation.projectedResidentByCode(signature.code,simulation.tick);
      // A changed view/actor is no longer the verified line's presentation.
      // Remove immediately rather than leaving a floating offscreen message.
      if(now>=approachNotice.until||!signature||!current||!residentAtAssignedGatePost(current,approachNotice.place,simulation.tick)||
        signature.code!==o.code||signature.actor!==o.actor||signature.session!==o.session||signature.rendererRevision!==o.rendererRevision||
        Math.hypot(signature.camera.x-signature.rendered.x,signature.camera.y-signature.rendered.y,signature.camera.z-signature.rendered.z)>3.5||
        Math.abs(signature.camera.y-signature.rendered.y)>1.25||!residentInFrontOfCamera(actor)||
        !!(residenceDoorAction&&!residenceDoorAction.hidden))finishApproachNotice();
      else if(residentApproachChanged(o,signature)&&now>=nextApproachScan){
        // Continue the already witnessed line only if its same body and native
        // sight survive the bounded current scan; no additional GPU readback.
        nextApproachScan=now+400;const currentObservation=approachObservation(actor,now);
        if(!currentObservation)finishApproachNotice();
        else{approachNotice.observation=currentObservation;return;}
      }else return;
    }
    if(approachPending||npcOfferInFlight||npcIgnoreInFlight||peerConversation.pendingNpcQuestion||now<nextApproachScan)return;
    nextApproachScan=now+400;
    const listener=chatterPlayer,principal=campaignInvitation.principal();if(!listener||!principal||directDoorPriority())return;
    // Only the already admitted actor pool; choose one cheap nearby visible
    // guard before current Simulation, structural or GPU checks. Never scan a roster.
    const m=CANONICAL_METRES_PER_SOURCE_UNIT,tick=simulation.tick;
    let chosen:pc.Entity|undefined,nearest=Infinity,chosenCode="";
    for(const [actor] of visibleActors){
      const r=actorResidents.get(actor);if(r?.role!=="guard"||r.activity!=="guard"||!r.grounded||r.indoors||
        !actor.enabled||!hasResidentMesh(actor)||!residentInFrontOfCamera(actor)||
        !localReactionCooldown.available(r.code,principal.code,tick))continue;
      const p=actor.getPosition(),distance=Math.hypot(p.x*m-listener.x,p.y*m-listener.y,p.z*m-listener.z);
      if(distance>INVITATION_REACH_M||Math.abs(p.y*m-listener.y)>1.25)continue;
      if(distance<nearest||distance===nearest&&r.code<chosenCode){chosen=actor;nearest=distance;chosenCode=r.code;}
    }
    if(!chosen){lastApproachSignature=undefined;return;}
    ensureEncounterCatalog();if(!localCatalog||!verifyResidentAtTap)return;
    const signature=approachSignature(chosen);if(!signature||!residentApproachChanged(lastApproachSignature,signature))return;
    lastApproachSignature=signature;
    const before=approachObservation(chosen,now);if(!before)return;
    approachPending=true;const gen=residentPickGeneration,actor=chosen;
    void verifyResidentAtTap(before.current,before.pixel.x,before.pixel.y,true).then(visible=>{
      if(!visible||gen!==residentPickGeneration||!approachPlayable())return;
      const after=approachObservation(actor,performance.now()),actualPrincipal=campaignInvitation.principal();
      if(!after||!actualPrincipal||actualPrincipal.code!==principal.code||!sameResidentApproach(before,after))return;
      const speaker=peerDialogueParticipant(after.current,peerFacts(after.current)),place=actualCurrentPlace(after.current);if(!speaker||!inspectionHint||!place)return;
      verifiedApproach={observation:after,principalCode:principal.code};
      try{
        const reaction=sharedEncounterProvider.contextual?.({speaker,actorPrincipal:{kind:"campaign-player",code:principal.code},seed:0});
        if(!reaction)return;
        const text=after.current.name+": "+reaction.question,priorText=inspectionHint.textContent??"",priorHidden=inspectionHint.hidden;
        // Existing readable gameplay hint, never the crosshair-bound E button.
        // Ordinary talk remains separately available for its true current target.
        showInspectionHint(text);
        if(inspectionHint.hidden||!inspectionHint.getClientRects().length||!localReactionCooldown.mark(after.code,principal.code,after.tick)){
          inspectionHint.textContent=priorText;inspectionHint.hidden=priorHidden;return;
        }
        approachNotice={observation:after,place,text,priorText,priorHidden,until:performance.now()+4000};
      }finally{verifiedApproach=undefined;}
    }).catch(()=>{}).finally(()=>{approachPending=false;});
  }
  pickResidentByKeyboard = () => {
    // Enter inspects only an actually rendered, canvas-visible SEED resident;
    // the same hit test accepts both pointer and touch taps on its illustration.
    const rect = canvas.getBoundingClientRect(), midpoint = new pc.Vec3(), head = new pc.Vec3(), center = new pc.Vec3();
    const candidates: { code: string; x: number; y: number; resident: Resident }[] = [];
    for (const actor of actors) {
      const resident = actorResidents.get(actor);
      if (!actor.enabled || !resident || !hasResidentMesh(actor) || !residentInFrontOfCamera(actor)) continue;
      characterVisuals.headPoint(actor, head);
      midpoint.lerp(actor.getPosition(), head, .5);
      camera.camera!.worldToScreen(midpoint, center);
      if (center.x < 12 || center.y < 12 || center.x > rect.width - 12 || center.y > rect.height - 12) continue;
      candidates.push({ code: resident.code, x: center.x, y: center.y, resident });
    }
    // Cheap nearest-first screen ordering precedes any expensive canvas hit
    // test. A visible resident near the screen centre now needs one full hit
    // scan instead of repeating it for every pooled actor.
    const selected = nearestPickableKeyboardResident(candidates, rect.width, rect.height, candidate => {
      const clientX = rect.left + candidate.x, clientY = rect.top + candidate.y;
      return document.elementFromPoint(clientX, clientY) === canvas &&
        pickResidentAt?.(clientX, clientY)?.code === candidate.code;
    });
    return selected
      ? { resident: selected.resident, clientX: rect.left + selected.x, clientY: rect.top + selected.y }
      : undefined;
  };
  const npcList = $("nearby-npc-list"), npcListStatus = $("npc-list-status");
  let nearestResidentPending = false, lastNpcListOpen = false, npcListSignature = "";
  const inspectResidentByCode = (code: string) => {
    const resident = simulation.projectedResidentByCode(code);
    if (!resident) return;
    residentPickGeneration++;
    showNpcPopup(resident, simulation.tick);
    document.querySelector<HTMLButtonElement>(".npc-close")?.focus({ preventScroll: true });
  };
  npcList.addEventListener("click", event => {
    const code = (event.target as Element).closest<HTMLButtonElement>("button[data-resident-code]")?.dataset.residentCode;
    if (code) {
      nearestResidentPending = false;
      inspectResidentByCode(code);
    }
  });
  const updateNpcList = (residents: readonly Resident[], loading: boolean, queryAvailable: boolean) => {
    const signature = JSON.stringify(residents.map(({ code, indoors }) => [code, indoors]));
    if (signature !== npcListSignature) {
      npcListSignature = signature;
      npcList.replaceChildren(...residents.map(resident => {
        const row = document.createElement("li"), button = document.createElement("button");
        button.type = "button";
        button.className = "icon-btn";
        button.dataset.residentCode = resident.code;
        button.textContent = `${resident.name} · ${resident.role.replaceAll("-", " ")}${resident.indoors ? " · indoors" : ""}`;
        row.append(button);
        return row;
      }));
    }
    setText(npcListStatus, !queryAvailable ? "Zoom in on a settlement to find nearby NPCs."
      : loading ? "Finding nearby residents…"
      : residents.length ? `${residents.length} nearby ${residents.length === 1 ? "resident" : "residents"}`
      : "No residents found near the map focus.");
  };
  let lastSimulationRealSecond = -1, lastResidentSnapshot = "";
  let actorSnapshotTick = -Infinity;
  let focusPreviewReady = residentFocusPreview && !residentFocusSavePreview;
  let focusSaveStatus = residentFocusSavePreview ? "waiting" : "disabled";
  let writeFocusSave: (() => "saved"|"unchanged"|"refused"|"blocked") | undefined;
  type LocalRoadState=import("./native-local-road-action.ts").LocalRoadControlState;
  let localRoadControl:{inspect:()=>LocalRoadState;change:(id:string,blocked:boolean)=>LocalRoadState}|undefined;
  let localRoadMarker:{a:{x:number;z:number;y:number};b:{x:number;z:number;y:number};centre:CanonicalPosition}|undefined;
  const markLocalRoad=(state:LocalRoadState)=>{
    if(state.state!=="ready"||!state.blocked){localRoadMarker=undefined;return;}
    const {from,to}=state.edge,centre={...sourceToLonLat(from.x,from.z),elevation:0};
    // Sample the known native edge once per explicit inspection/event, not a
    // terrain/road query on every display frame.
    localRoadMarker={a:{...from,y:localVisibleSurfaceHeight(from.x,from.z)+.35},
      b:{...to,y:localVisibleSurfaceHeight(to.x,to.z)+.35},centre};
  };
  /** Actual main source owner: same existing resident batch and sampled
   * clock. Revision is the independently issued sample sequence, and current
   * sparse source witness revalidates protection/closure events at receipt.
   * Natural clock/cursor progress does not invalidate a protected main actor. */
  let profileScopeAttempted=false;
  const readMainResidentProvenance=(job:ResidentQueryJob,context:ResidentProvenanceContext)=>{
    const campaign=campaignIdentity;
    if(!campaign||campaign.id!==context.campaignId||campaign.seed!==WORLD_SEED||context.seed!==WORLD_SEED||
      context.foundation!==WORLD_FOUNDATION_VERSION||Math.abs(simulation.tick-context.tick)>RESIDENT_SNAPSHOT_MAX_LAG_TICKS||job.tick!==context.tick||
      job.id!==context.jobId||job.key!==context.viewKey||!job.shard||
      job.shard.index!==context.shard.index||job.shard.count!==context.shard.count)return null;
    // Context is independently derived once by residentContextForJob for
    // capture/acceptance; do not repeat the same local bucket enumeration.
    const owners=context.owners;
    const scope=new Set(owners),profileScope=campaign.id+"/";
    if(!profileScopeAttempted){
      profileScopeAttempted=true;
      restoreResidentProfileExceptionScope(profileScope,MAIN_SPARSE_READ_LIMIT);
      // A concurrent change invalidates the existing snapshot, not a repeated
      // full key scan on every query. New page/campaign restore may reopen it.
      window.addEventListener("storage",event=>{
        if(event.key===null||event.key?.startsWith("advisor.character.v1."+profileScope))invalidateResidentProfileExceptionScope();
        // External sparse mutation requires fresh local authority before another
        // predictive pose. No scan or write from the event handler.
        if(event.key===null||event.key?.includes(campaign.id))simulation.clearLocalResidentAuthority();
      });
    }
    const profileEvidence=residentProfileExceptionScope(profileScope,scope,MAIN_SPARSE_READ_LIMIT),
      profiles=profileEvidence?.profiles??cachedResidentProfileEvidence(profileScope,scope,MAIN_SPARSE_READ_LIMIT),
      actual=simulation.residentSparseMovementEvidence(scope,MAIN_SPARSE_READ_LIMIT),
      local=readLocalResidentExceptionScope(journalStorage,campaign,WORLD_FOUNDATION_VERSION,owners,focusPreviewReady&&Boolean(writeFocusSave));
    if(!profiles||!actual)return null;
    // A valid empty sparse store means no accepted exception. Corrupt,
    // unavailable or unrestored legacy changes remain conservative local cases.
    const journeysRestored=journalCampaign===campaign&&journalWritable&&journalStorageTrusted&&journalStatus.saved&&
      residentJourneyProvenanceRestored;
    const profileComplete=new Set(profileEvidence?.completeOwners??[]);
    return {profiles,...actual,journeysRestored,completeOwners:owners.map(owner=>{
      const row=local?.find(value=>value.owner===owner);
      return {owner,profiles:profileComplete.has(owner),movement:row?.movement??false,closures:row?.closures??false,closureWitness:row?.closureWitness,closureEntities:row?.closureEntities};
    })};
  };
  const authorityEpoch=(campaignIdentity?.id??"unavailable")+"-"+Math.floor(performance.timeOrigin);
  let authoritySampleRevision=0;
  const residentContextForJob=(job:ResidentQueryJob,revision:number):ResidentProvenanceContext|null=>{
    const campaign=campaignIdentity;
    if(!campaign||!job.shard||campaign.seed!==WORLD_SEED)return null;
    const place=nearestPlace(job.x,job.z);
    if(!place||place.code!==job.placeCode)return null;
    const country=countries.find(entry=>entry.continent===place.continent&&entry.id===place.country);
    const owners=country&&simulation.residentProvenanceOwners(job.x,job.z,job.radius,country.code);
    if(!owners)return null;
    return {campaignId:campaign.id,seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,epoch:authorityEpoch,
      revision,jobId:job.id,viewKey:job.key,tick:job.tick,shard:job.shard,owners};
  };
  residentAuthorityHost={
    capture(job){
      const revision=++authoritySampleRevision,context=residentContextForJob(job,revision);
      if(!context)return null;
      const capture=captureMainResidentProvenance(context,readMainResidentProvenance(job,context));
      return capture?{capture,revision,transport:{campaignId:context.campaignId,epoch:context.epoch,revision,packet:capture.packet,closures:capture.closures}}:null;
    },
    accept(capture,job,revision){
      const context=residentContextForJob(job,revision);
      return !!context&&mainResidentPolicyStillCurrent(capture,context,readMainResidentProvenance(job,context));
    },
  };
  let nextFocusSaveMs = 0;
  let hadCarriedFocus = false;
  const focusSaveUnavailable = (reason: string) => {
    focusSaveStatus = reason;
    writeFocusSave = undefined;
    showCampaignNotice(reason);
  };
  const startFocusSave = async () => {
    if (!residentFocusSavePreview) return;
    // An evidence session must never arm a durable checkpoint: a pinned or later
    // evidence time would otherwise be written on pagehide.
    if (!evidenceAllowsSave(evidenceClock)) { focusSaveStatus = "disabled — evidence clock"; return; }
    const campaign = campaignIdentity;
    if (!campaign || !journalStorage || !navigator.locks || !journalStatus.saved) {
      focusSaveUnavailable("Movement preview saves require a readable campaign and exclusive browser storage.");
      return;
    }
    const [{focusCheckpointStore,residentFocusStorageKey},{createRoadFocusTransaction},{nativeRoadAtMapFocus}]=await Promise.all([
      import("./resident-focus-storage.ts"),import("./road-focus-transaction.ts"),import("./native-local-road-action.ts")]);
    if (!evidenceAllowsSave(evidenceClock)) return;
    // Keep the same campaign writer for this document's lifetime. A second tab
    // can still display the game, but cannot load or recreate a divergent walk.
    await navigator.locks.request(residentFocusStorageKey(campaign, WORLD_FOUNDATION_VERSION), { ifAvailable: true }, async lock => {
      if (!evidenceAllowsSave(evidenceClock)) return;
      if (!lock) { focusSaveUnavailable("Another tab owns this campaign's movement preview save."); return; }
      // The exact same exclusive campaign lock owns the sparse world change
      // and carried route receipt. Recover a durable interrupted pair first.
      const roadTx=createRoadFocusTransaction(journalStorage,campaign,WORLD_FOUNDATION_VERSION);
      const recovery=roadTx.recover();
      if(recovery!=="empty"&&recovery!=="saved"){focusSaveUnavailable("Local street change needs storage recovery. Previous records were preserved.");return;}
      const storage=focusCheckpointStore(roadTx.port,campaign,WORLD_FOUNDATION_VERSION);
      if(!simulation.configureResidentRoadClosures(campaign,roadTx.port)){
        focusSaveUnavailable("Local street authority could not be opened.");return;
      }
      const loaded = storage.load();
      if (loaded.kind === "invalid") { focusSaveUnavailable(loaded.reason); return; }
      if (loaded.kind === "found" && !simulation.restoreResidentFocusCheckpoint(campaign,
          loaded.receipt, Math.max(simulation.tick, clock.tickAt(Date.now())))) {
        focusSaveUnavailable("Saved movement could not be replayed, so the movement preview is off.");
        return;
      }
      focusPreviewReady = true;
      focusSaveStatus = loaded.kind === "found" ? "restored" : "ready";
      hadCarriedFocus = simulation.residentFocusWalkCount > 0;
      writeFocusSave = () => {
        const receipt = simulation.residentFocusCheckpoint(campaign);
        const write = runEvidenceSafeSave(evidenceClock, () => receipt ? storage.save(receipt) : "refused");
        evidenceClock = write.state;
        if (write.result === "blocked") return "blocked";
        if (!receipt || write.result === "refused") {
          focusSaveUnavailable("Current movement could not be saved. The previous movement save was kept.");
          return "refused";
        }
        hadCarriedFocus = receipt.walks.length > 0;
        nextFocusSaveMs = Date.now() + 2_000;
        return write.result;
      };
      const canInspect=()=>campaignIdentity===campaign&&focusPreviewReady&&Boolean(writeFocusSave)&&
        evidenceAllowsSave(evidenceClock)&&ready&&!inspection&&!globeShown&&projectionTransition<=.001&&
        !document.hidden&&view.halfHeight*CANONICAL_METRES_PER_SOURCE_UNIT<=80;
      const inspect=():LocalRoadState=>{
        if(!canInspect())return {state:"read-only"};
        const selected=nativeRoadAtMapFocus({x:view.x,z:view.z});
        if(selected.state!=="selected")return selected;
        const info=simulation.readResidentRoadClosure(selected.edge);
        return info.state==="invalid"?{state:"invalid"}:{state:"ready",edge:selected.edge,blocked:info.state==="blocked"};
      };
      localRoadControl={
        inspect(){const result=inspect();markLocalRoad(result);return result;},
        change(id,blocked){
          const selected=inspect();
          // Recompute the exact current owner/segment on the deliberate click
          // so a stale selection or incorrect world can never mutate a road.
          if(selected.state!=="ready"||selected.edge.entity!==id)return {state:"invalid"};
          if(selected.blocked===blocked)return selected;
          const writer=writeFocusSave;
          if(!writer||!roadTx.begin(selected.edge.owner))return {state:"read-only"};
          // Only elapsed time through the real current view is advanced.
          simulation.stepResidentFocus(Math.max(simulation.tick,effectiveTick(Date.now())),
            isHeroScale(view.halfHeight)?{...view,...movementFocusBuffer}:undefined);
          const changed=simulation.setResidentRoadClosure(selected.edge,blocked,true);
          if(changed.status!=="saved"){roadTx.abort();return {state:"invalid"};}
          const saved=writer();
          if(saved!=="saved"&&saved!=="unchanged"){
            roadTx.abort();focusSaveUnavailable("Local street change was not saved. Reload to restore the durable campaign.");return {state:"read-only"};
          }
          let committed=roadTx.commit();
          if(committed==="pending"&&roadTx.recover()==="saved")committed="saved";
          if(committed!=="saved"){
            focusSaveUnavailable("Local street change could not be confirmed. Reload for storage recovery.");return {state:"read-only"};
          }
          // A durable owner change is a real write even with no carried NPC.
          evidenceClock=runEvidenceSafeSave(evidenceClock,()=>"saved").state;
          const result:LocalRoadState={...selected,blocked};markLocalRoad(result);return result;
        }
      };
      // If elapsed closed time completed every stored walk, write an empty
      // checkpoint now so a future session cannot revive the old position.
      if (loaded.kind === "found" && loaded.receipt.walks.length && !hadCarriedFocus) writeFocusSave();
      // Keep the lock even if saving fails, until this document is discarded.
      await new Promise<void>(() => {});
    });
  };
  const beginFocusSave = () => { void startFocusSave().catch(() => {
    if (evidenceAllowsSave(evidenceClock))
      focusSaveUnavailable("The browser could not open the movement preview save.");
  }); };
  if (residentFocusPreview) document.addEventListener("visibilitychange", () => {
    if (!focusPreviewReady) return;
    // Spend elapsed time under the prior camera up to the visibility event.
    // A hidden tab has no observed area; if animation is suspended, the first
    // resumed frame consumes the hidden interval at the distant pace, before
    // the new close camera is installed. Never replay it as observed time.
    simulation.stepResidentFocus(Math.max(simulation.tick, effectiveTick(Date.now())), undefined);
    focusLastCandidateSecond = -1;
    focusLastCandidateSnapshot = "";
    if (document.hidden && (hadCarriedFocus || simulation.residentFocusWalkCount)) writeFocusSave?.();
  });
  if (animalFocusPreview) document.addEventListener("visibilitychange", () => {
    const tick = effectiveTick(Date.now());
    duckScene?.clearFocus(tick);
    frogScene?.clearFocus(tick);
    gazelleScene?.clearFocus(tick);
    pigeonScene?.clearFocus(tick);
    eagleScene?.clearFocus(tick);
    rabbitScene?.clearFocus(tick);
    dogScene?.clearFocus(tick);
    wolfGame?.controller.stepFocus(tick);
  });
  if (residentFocusSavePreview) addEventListener("pagehide", () => {
    if (!evidenceAllowsSave(evidenceClock)) return; // never persist an evidence session
    if (!writeFocusSave || (!hadCarriedFocus && !simulation.residentFocusWalkCount)) return;
    simulation.stepResidentFocus(Math.max(simulation.tick, clock.tickAt(Date.now())), undefined);
    writeFocusSave();
  });
  residentResultReady = () => { lastSimulationRealSecond = -1; };
  if (pendingSiteVisitHistory !== undefined) {
    void simulation.restoreSiteVisitHistory(pendingSiteVisitHistory).then(restored => {
      if (restored) {
        residentPhaseTimings.clearPending();
        residentQueries.clear();simulation.clearLocalResidentAuthority();
        lastSimulationRealSecond = -1;
        // Only now, after Simulation has revalidated every stored journey, may
        // the history be promoted to durable authority.
        if(journalStorageTrusted&&(journalIsLegacyImport||journalPendingPromotion)){
          journalStatus=commitAcceptedJournal();
          if(journalStatus.saved){
            if(journalIsLegacyImport&&journalStorage){
              // Preserve the existing, verified one-time legacy import protocol.
              try{journalStorage.removeItem(LEGACY_SITE_VISITS_KEY);}catch{/* leave it; harmless */}
            }
            if(journalPendingPromotion)journalStatus={saved:true,recovered:"An interrupted save was completed after native replay."};
          }
        }
        journalWritable=journalStorageTrusted;
        residentJourneyProvenanceRestored=journalStorageTrusted&&journalStatus.saved;
      } else if (campaignJournal.events.length > 0) {
        // Stored history exists but the world refuses it. Do not apply it, do not
        // pretend it was saved, and never repair it into something plausible.
        if (journalIsLegacyImport) {
          // It arrived only by migration, so discard it rather than poisoning
          // every later session with a record the world has already rejected.
          campaignJournal = emptyJournal(journalCampaignId);
          journalStatus = { saved: false, problem: "A migrated journey history was rejected by Simulation and was not kept." };
        } else {
          journalStatus = { saved: false, problem: simulation.lastReplayProblem
            ?? "The stored campaign history was rejected by Simulation and was not applied." };
        }
      }
      if (restored) beginFocusSave();
      else if (residentFocusSavePreview) focusSaveUnavailable("Movement preview did not open because the journey history could not be restored.");
    });
  } else beginFocusSave();
  // A suggestion originates only from an actually inspected NPC. The player
  // cannot set acceptance or create route stations; Simulation asks the
  // original resident and strictly validates each canonical walking leg.
  setSiteVisitAdvisor(async code => {
    const result = await simulation.considerAdvisorSiteVisit(code);
    if (result.started) {
      const problem=saveSiteVisits(code,result.started);
      if(problem)result.message+=" "+problem;
      residentPhaseTimings.clearPending();
      residentQueries.clear();simulation.clearLocalResidentAuthority();
      lastSimulationRealSecond = -1;
    }
    return result;
  });
  // Handing an item over: Simulation proves the two people are physically close,
  // the inventory record is the only thing that may change a holder, and the
  // result is reported verbatim (accepted or refused) with nothing invented.
  setItemGiveAdvisor(async (code) => {
    const giver = simulation.residentByCode(code) ?? simulation.projectedResidentByCode(code);
    if (!giver) return { accepted: false, message: "That resident could not be resolved, so nothing changed." };
    const held = holderItems(code);
    if (!held.length) return { accepted: false, message: "They are carrying nothing they could offer." };
    const item = held[0];
    // Nearest other grounded resident in the same settlement.
    let receiverCode = "", receiverDistance = Infinity;
    for (const resident of actorResidents.values()) {
      if (resident.code === code || !resident.grounded || resident.settlement !== giver.settlement) continue;
      const distance = Math.hypot(resident.position.lon - giver.position.lon,
        resident.position.lat - giver.position.lat);
      if (distance < receiverDistance) receiverDistance = distance, receiverCode = resident.code;
    }
    if (!receiverCode) return { accepted: false, message: `Nobody else is standing close enough to take the ${item.name.toLowerCase()}.` };
    const receiver = simulation.projectedResidentByCode(receiverCode);
    if (!receiver) return { accepted: false, message: "The other person could not be resolved, so nothing changed." };
    const day = localDayIndex(simulation.tick, giver.position.lon);
    const outcome = performItemTransfer(inventory, giver, receiver, day, itemExchangeLegalBetween);
    if (outcome.accepted) {
      inventory = outcome.state;
      saveInventory();
    }
    return { accepted: outcome.accepted, message: outcome.message };
  });
  // The Advisor conversation panel uses the very same validated path.
  adviseExecutor = async (code, options) => {
    const result = await simulation.considerAdvisorSiteVisit(code, options);
    if (result.started) {
      const problem=saveSiteVisits(code,result.started);
      if(problem)result.message+=" "+problem;
      residentPhaseTimings.clearPending();
      residentQueries.clear();simulation.clearLocalResidentAuthority();
      lastSimulationRealSecond = -1;
    }
    return result;
  };
  let lastResidentDetailVisible = smallDetailsVisible;
  let lastHeroScale = isHeroScale(view.halfHeight);
  let lastResidentInspectorOpen = !$("travel-panel").hidden;
  const labelNodes = new Map<string, HTMLElement>();
  const labels = $("map-labels");
  // Presentation-only ambient exchange between nearby rendered residents.
  const chatterHead = new pc.Vec3(), chatterScreen = new pc.Vec3();
  const chatterOcclusion=new Map<pc.Entity,{code:string;x:number;y:number;z:number;screenX:number;screenY:number;camera:pc.Vec3;visible:boolean}>();
  const chatterBodyOcclusion=new Map<string,boolean>();
  let chatterPairMemo:{key:string;clear:boolean}|undefined,lastChatterScan=-Infinity,chatterScanDue=false;
  const npcVoice=mountAmbientLocalSpeech($("graphics-settings"));app.once("destroy",()=>npcVoice.dispose());
  const chatter = createAmbientChatter($("ambient-chatter"), {
    readClock: () => performance.now(),
    encounterProvider:sharedEncounterProvider,listener:()=>chatterPlayer,
    onContextualAdmitted:(_plan,speaker,listener,tick)=>{localReactionCooldown.mark(speaker,listener,tick);},
    pairVisible:(a,b)=>{
      const key=[a.code,b.code].sort().join("|");
      if(chatterPairMemo?.key===key)return chatterPairMemo.clear;
      if(!chatterScanDue||!camera.camera)return false;
      // Only the bounded candidate pairs: a visible head above a wall is not sufficient
      // if the actual painted resident body is hidden behind that wall.
      const lens=camera.camera,rect=canvas.getBoundingClientRect();
      const bodyVisible=(p:ChatterActor)=>{
        const actor=actors.find(v=>v.enabled&&actorResidents.get(v)?.code===p.code&&actorSources.has(v));
        if(!actor)return false;
        const known=chatterBodyOcclusion.get(p.code);if(known!==undefined)return known;
        const head=new pc.Vec3(),middle=new pc.Vec3(),screen=new pc.Vec3();
        characterVisuals.headPoint(actor,head);middle.lerp(actor.getPosition(),head,.5);lens.worldToScreen(middle,screen);
        const visible=screen.x>=0&&screen.y>=0&&screen.x<=rect.width&&screen.y<=rect.height&&document.elementFromPoint(rect.left+screen.x,rect.top+screen.y)===canvas&&
          !solidWorldBlocksTap(screen.x,screen.y,lens.viewMatrix.transformPoint(middle,new pc.Vec3()).z,lens,true);
        chatterBodyOcclusion.set(p.code,visible);return visible;
      };
      let clear=bodyVisible(a)&&bodyVisible(b);
      if(clear&&inspection){
        // Current native walls/terrain/open leaves: a narrow chest-level
        // line is read-only sight validation, not a character walking command.
        const m=CANONICAL_METRES_PER_SOURCE_UNIT;
        const inFrame=(p:ChatterActor)=>{const s=renderFrame.renderToSource(p.x/m,p.z/m),v=inspection!.frame.sourceToRender(s.x,s.z);return {x:v.x*m,z:v.z*m,y:(p.y??0)+1.2};};
        clear=inspection.native.clear(inFrame(a),inFrame(b),{radiusM:.035,heightM:.08})===true;
      }
      chatterPairMemo={key,clear};return clear;
    },
  });
  let labelFingerprint = "";
  let labelAnchorKey = "";
  let labelMeasurementsDirty = true;
  const labelDimensions = new Map<string, { width: number; height: number }>();
  let measuredObstacles: { x: number; y: number; width: number; height: number }[] = [];
  const invalidateLabelMeasurements = () => { labelMeasurementsDirty = true; };
  // ResizeObserver reports font, zoom, CSS and content size changes without
  // reading layout on every unchanged game frame.
  const labelResizeObserver = new ResizeObserver(invalidateLabelMeasurements);
  const obstacleResizeObserver = new ResizeObserver(invalidateLabelMeasurements);
  const obstacleAttributes = new MutationObserver(invalidateLabelMeasurements);
  for (const name of [
    "masthead", "region-panel", "cell-panel", "travel-panel", "bottom-bar",
    "map-controls", "telemetry", "focus-coordinates", "centre-marker",
  ]) {
    for (const node of Array.from(document.querySelectorAll(`#${name},.${name}`))) {
      obstacleResizeObserver.observe(node);
      obstacleAttributes.observe(node, {
        attributes: true,
        attributeFilter: ["class", "style", "hidden"],
      });
    }
  }
  window.addEventListener("resize", invalidateLabelMeasurements);
  document.fonts?.addEventListener("loadingdone", invalidateLabelMeasurements);
  $("backend").textContent =
    `PlayCanvas 2.23.0 · ${device.deviceType === "webgpu" ? "WebGPU" : "WebGL2"}`;
  $("backend").title = rendererState.fallbackReason;
  let statsElapsed = 0,
    frames = 0,
    fps = 0;
  let resolutionFrames = 0, resolutionSeconds = 0;
  let cpuFrameStartedAt = 0;
  let groundBillboards:ReturnType<typeof createGroundBillboardDriver>|undefined, groundBillboardRequested=false;
  let fieldCrops:ReturnType<typeof createFieldCropScene>|undefined,cropRequested=false,cropTiles:CropTile[]=[],cropKey="";
  let themedExteriorKey="";
  let forestCentreKey="",forestHalo:readonly Tile[]=[],forestDemand:ForestBillboardDemand|undefined,nextForestSurvey=0;
  // Only the local EVPC acceptance harness can compare this authoring layer off.
  const allowForestDressing=!residenceLocalEvidence||new URLSearchParams(location.search).get("forest-dressing")!=="off";
  function updateForestDemand(){
    const view=inspection;
    if(!allowForestDressing||!view||!layers.nature||deepSurfacePaused||residenceOpenDraw||(caveDraw?.motion?.currentSide()==="underground"&&!currentMineLookout())){
      forestDemand=undefined;nextForestSurvey=0;return;
    }
    const now=performance.now();
    if(now<nextForestSurvey)return forestDemand;
    nextForestSurvey=now+160;
    const focus=inspectionViewPoint(view.frame,view.pose),centre=inspectionTile(focus.x,focus.z);
    if(!centre){forestDemand=undefined;return;}
    if(centre.key!==forestCentreKey){
      forestCentreKey=centre.key;
      const cells:Tile[]=[];
      for(let z=-2;z<=2;z++)for(let x=-2;x<=2;x++){
        const t=inspectionTile(wrapX(centre.minX+2*x+1),centre.minZ+2*z+1);
        if(t)cells.push(t);
      }
      forestHalo=cells;
    }
    const installed=forestHalo.flatMap(tile=>{
      const owner=tileCache.get(tile.key);
      return owner?.workerSeed===WORLD_SEED&&owner.billboardInput&&owner.tile.size===2?
        [{tile:owner.tile,serial:owner.serial}]:[];
    });
    const targets=installed.filter(({tile})=>{
      const owner=tileCache.get(tile.key);
      return owner?.entity.enabled&&(owner.fpsForest||owner.entity.findByName("fpsMidNature"))&&
        Math.abs(wrapX(tile.minX-centre.minX))<=2&&Math.abs(tile.minZ-centre.minZ)<=2;
    }).sort((a,b)=>{
      const dist=(t:Tile)=>Math.hypot(wrapX(t.minX-centre.minX),t.minZ-centre.minZ);
      return dist(a.tile)-dist(b.tile)||compareText(a.tile.key,b.tile.key);
    }).slice(0,9);
    forestDemand=targets.length?{installed,targets}:undefined;
    return forestDemand;
  }
  let exteriorThemedSources:readonly ThemedWorldSource[]=[];
  const allowMarketDressing=!residenceLocalEvidence||new URLSearchParams(location.search).get("market-dressing")!=="off";
  let themedScene:ReturnType<typeof createThemedWorldScene>|undefined,themedRequested=false;
  let publicSignScene:ReturnType<typeof createPublicSignScene>|undefined,publicSignRequested=false,nextPublicSignProbe=0,publicSignFrameRevision=-1;
  const publicSignReceipts=new WeakMap<CachedTile,readonly PublicSign[]>();
  const signOwnerCurrent=(row:CachedTile|undefined,serial?:number)=>Boolean(row?.kind==="detail"&&row.tile.size===2&&row.workerSeed===WORLD_SEED&&
    (serial===undefined||row.serial===serial)&&row.entity.enabled&&row.entity.findByName("structures")?.enabled&&inspectionDetail?.get(row.tile.key,row.serial));
  function updatePublicSigns(){
    const view=inspection;
    if(!ready||!view||deepSurfacePaused||caveDraw?.open||projectionTransition>.001||!layers.structures||document.hidden){
      publicSignScene?.hide();nextPublicSignProbe=0;return;
    }
    if(publicSignFrameRevision!==renderFrame.stats.rebases){publicSignScene?.hide();publicSignFrameRevision=renderFrame.stats.rebases;nextPublicSignProbe=0;}
    // Retire stale visual receipts immediately; a short selection cadence must
    // never leave a sign hanging from an evicted/replaced native wall.
    if(publicSignScene?.active().some(s=>!signOwnerCurrent(tileCache.get(s.tileKey),s.serial)))publicSignScene.hide();
    const now=performance.now();if(now<nextPublicSignProbe)return;nextPublicSignProbe=now+250;
    const point=inspectionViewPoint(view.frame,view.pose),owners=inspectionFocusKeys.map(k=>tileCache.get(k)).filter((r):r is CachedTile=>!!r&&signOwnerCurrent(r));
    owners.sort((a,b)=>Math.hypot(wrapX(a.tile.minX+a.tile.size/2-point.x),a.tile.minZ+a.tile.size/2-point.z)-Math.hypot(wrapX(b.tile.minX+b.tile.size/2-point.x),b.tile.minZ+b.tile.size/2-point.z));
    // At most one new fine-owner proof per cadence. Reuse its already
    // retained native geometry buffers, not a second worker or a mesh clone.
    const probe=owners.find(r=>!publicSignReceipts.has(r));
    if(probe){
      const walls=probe.inspectionSource?.layerArgs[2][0];
      const receipts=walls?.indices.length?nativePublicBuildingSigns(WORLD_SEED,probe.tile,probe.serial,featuresFor(probe.tile),walls):[];
      publicSignReceipts.set(probe,receipts);
    }
    const previous=new Set(publicSignScene?.active().map(r=>r.id)),rows=selectPublicSigns(owners.flatMap(r=>publicSignReceipts.get(r)??[]),point,previous);
    if(rows.length&&!publicSignRequested){
      publicSignRequested=true;
      void import("./public-sign-scene.ts").then(({createPublicSignScene})=>{
        publicSignScene=createPublicSignScene(app,flatRoot,renderFrame,bytes=>{
          if(uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return false;
          const m=terrainAdmissionEstimate();
          if(!streamingMemoryReservationFits(m.cpuBytes,m.gpuBytes,bytes,streamingBudget))return false;
          uploadsThisFrame++;maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);return true;
        },delta=>{cachedGeometryBytes=Math.max(0,cachedGeometryBytes+delta);});
      }).catch(error=>console.warn("Public sign atlas unavailable",error));
    }
    publicSignScene?.setRows(rows);
  }
  let themedPriorityFrame=0;
  let fungalGroundLast=EMPTY_FUNGAL_GROUND,fungalGroundKeys:readonly string[]|undefined,fungalGroundUpload=-1;
  let fungalGroundMeshes=new Set<pc.MeshInstance>();
  function syncFungalGround(){
    const lights=themedScene?.activeFungalGround()??EMPTY_FUNGAL_GROUND;
    if(!lights.length&&!fungalGroundMeshes.size)return;
    if(lights===fungalGroundLast&&activeKeys===fungalGroundKeys&&meshGroupUploads===fungalGroundUpload)return;
    fungalGroundLast=lights;fungalGroundKeys=activeKeys;fungalGroundUpload=meshGroupUploads;
    const next=new Set<pc.MeshInstance>();
    if(lights.length)for(const key of activeKeys){
      const r=tileCache.get(key);if(!r?.entity.enabled||r.kind!=="detail"||r.workerSeed!==WORLD_SEED||r.tile.size!==2)continue;
      const local=groundFungalForTile(r.tile,lights);if(!local.length)continue;
      const child=r.entity.findByName("terrain") as pc.Entity|null,mesh=child?.render?.meshInstances[0];
      if(!child?.enabled||!mesh?.visible||mesh.material!==terrainMaterial)continue;
      applyFungalGround(mesh,local);next.add(mesh);
    }
    for(const mesh of fungalGroundMeshes)if(!next.has(mesh))applyFungalGround(mesh,EMPTY_FUNGAL_GROUND);
    fungalGroundMeshes=next;
  }
  let nativeMasonryInstance:pc.MeshInstance|undefined,nativeMasonryKey="";
  let windowContactSlots:readonly WindowContactShadow[]=[],windowDirectionKey="",windowDirectionSource:ThemedWorldSource|undefined,windowDirectIds:readonly string[]=[]; let windowContactKey="",windowContactSource:ThemedWorldSource|undefined,windowContactReceipt:{owner:string;room:string;ids:readonly string[]}|undefined; let bounceKey="",propRoomBounce:RoomBounce|undefined,windowSkyKey="",propWindowSky:ResidenceWindowSky|undefined,bounceReceipt:{id:string;roomKey:string;owner:string}|undefined;
  let residenceSourceRoster:readonly ThemedWorldSource[]=[];
  let caveThemedSerial=0;
  let cachedCaveThemed:{draw:CaveDraw;section:CavePacket["first"];id:string;source:ThemedWorldSource|undefined;stamp:Parameters<CavePacket["contactCues"]>[2]}|undefined;
  let contactScene:ReturnType<typeof createEnclosedContactScene>|undefined;
  let contactCueSource:ThemedWorldSource|undefined,contactCueKey="",contactCueRows:readonly InteriorContactPatch[]=[];
  function verifiedOpenUndergroundSource(draw:ReturnType<typeof currentCaveDraw>){
    if(!draw?.open||draw.motion?.currentSide()!=="underground"||draw.contact!==draw.themedSection.contact){
      cachedCaveThemed=undefined;return;
    }
    const section=draw.themedSection,id=draw.currentSection;
    const isAsh=draw.target.kind==="sunken-stair";
    if(isAsh){
      const view=inspection,receipt=draw.target.receipt,local=view&&draw.packet.local(view.pose.feet);
      if(!view||!local||receipt.interiorId!==ASH_DUNGEON_ID||draw.plan.recipeVersion!==SUNKEN_STAIR_VERSION||
         id!==ASH_DUNGEON_SECTION||draw.sectionSignature!==section.loadedSectionKey||
         section.localGround(local.acrossM,local.inwardM,receipt.interiorId)?.owner!==ASH_DUNGEON_SECTION){
        cachedCaveThemed=undefined;return;
      }
    }else if(section.nativeFixtures?.shell!==(draw.target.kind==="mine"?"stock-mine":"stock-cave")||
      (section.nativeFixtures.stockLights!=="none"&&
       !(section.nativeFixtures.stockLights==="kerran-baked"&&section.pilotTorches.length>0)&&
       !(section.nativeFixtures.stockLights==="mine-baked"&&section.mineLanterns.length>0))){
      cachedCaveThemed=undefined;return;
    }
    if(cachedCaveThemed?.draw===draw&&cachedCaveThemed.section===section&&cachedCaveThemed.id===id)return cachedCaveThemed.source;
    const {key,serial,receipt}=draw.target,nativeSerial=++caveThemedSerial;
    // Exact Ash has no installed torch/extra fixture; the packet seals the stock
    // section itself. The planned link routes remain reserved by the planner.
    const stamp={interiorId:receipt.interiorId,outsideSurfaceKey:key,
      ownerSerial:serial,displaySerial:serial,collisionSerial:serial,nativeSerial,sectionId:id,
      loadedSectionKey:draw.sectionSignature,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial,rects:[]}};
    const ordinary:ThemedWorldSource["props"]=isAsh?draw.packet.ashDressing(WORLD_SEED,section,stamp):
      draw.packet.dressing(WORLD_SEED,section,stamp).map(row=>({
        id:row.id,art:{family:"natural" as const,kind:row.model,variant:row.variant},x:row.x,z:row.z,
        y:row.y+MEDIEVAL_WORLD_PROP_RECIPES[row.model].heightM*.5,yaw:row.yaw,mineLightTier:row.mineLightTier,
      }));
    const fungal=draw.packet.fungalDressing(WORLD_SEED,section,stamp),props=[...ordinary,...fungal.props];
    const routeLights=draw.routeFixtureDraw&&draw.shell?.enabled&&draw.mesh===draw.shell.render?.meshInstances[0]?.mesh?
      draw.packet.routeLights(section,stamp):[];
    const source:ThemedWorldSource|undefined=props.length||routeLights.length?{id:draw.target.kind+"/"+receipt.interiorId,serial:nativeSerial,props,fungalLights:fungal.lights,routeLights}:undefined;
    cachedCaveThemed={draw,section,id,source,stamp};return source;
  }

  function verifiedOpenResidenceSource(){
    const view=inspection,draw=residenceDraw,open=residenceOpenDraw;
    if(!view||!draw?.dressingStream||!draw.entity.enabled||open?.frame!==view.frame||
       open.serial!==draw.serial||open.id!==draw.id||open.key!==draw.key)return;
    const owner=tileCache.get(draw.key);
    if(!owner?.entity.enabled||owner.serial!==draw.serial||owner.workerSeed!==WORLD_SEED)return;
    const nativeSource=owner.residenceInteriorSources?.find(s=>s.interiorId===draw.id);
    if(!nativeSource||(!(open.debugOnly&&debugMode.enabled)&&!residenceCameraAccess(nativeSource).ok))return;
    const feet=inspectionViewPoint(view.frame,view.pose),local=draw.placement.fromWorld({...feet,y:view.pose.feet.y});
    if(local.inwardM<=.12||local.inwardM>=draw.room[3]||local.acrossM<draw.room[0]||local.acrossM>draw.room[2])return;
    const lightingPeriod=residenceLightingPeriod(localSecondOfDay(simulation.tick,flatToLonLat(feet.x,feet.z).lon),eveningGlow);
    const props=draw.dressingStream.update(local,performance.now(),uploadsThisFrame<streamingBudget.maxUploadsPerFrame,lightingPeriod);
    const room=draw.dressingStream.activeRoom(local,lightingPeriod),wholeHomeLights=ordinaryResidenceLightOwner(nativeSource);
    if(!props.length)draw.themed=undefined;
    else if(draw.themed?.props!==props||draw.themed.residenceLightRoom!==room||draw.themed.wholeHomeLights!==wholeHomeLights)
      draw.themed={id:"residence/"+draw.id,serial:draw.serial,props,residenceLightRoom:room,wholeHomeLights};
    return draw.themed;
  }
  let towerDressingCache:{key:string;index:object;source:ThemedWorldSource|undefined}|undefined;
  function verifiedBorderTowerSource(){
    const v=inspection;
    if(!v?.pose.grounded){return towerDressingCache=undefined;}
    const q=inspectionViewPoint(v.frame,v.pose),tile=inspectionTile(q.x,q.z),row=tile&&tileCache.get(tile.key),r=row?.inspectionBorderTower;
    const index=row&&inspectionDetail?.get(row.tile.key,row.serial);
    if(!r||!row||!index||!row.entity.enabled||!row.entity.findByName("structures")?.enabled||row.workerSeed!==WORLD_SEED){return towerDressingCache=undefined;}
    const floor=borderTowerDressingFloor(r,{...q,y:v.pose.feet.y});
    if(floor===undefined){return towerDressingCache=undefined;}
    const key=row.serial+":"+r.id+":"+floor;
    if(towerDressingCache?.key===key&&towerDressingCache.index===index)return towerDressingCache.source;
    const frame=new LocalRenderFrame(row.tile.minX+row.tile.size/2,row.tile.minZ+row.tile.size/2);
    const source=borderTowerDressing(r,row.serial,floor,(x,z,owner,reach)=>{
      const at=frame.sourceToRender(x,z);
      return index.stackedSupport(at.x*CANONICAL_METRES_PER_SOURCE_UNIT,at.z*CANONICAL_METRES_PER_SOURCE_UNIT,owner,reach);
    });
    towerDressingCache={key,index,source};return source;
  }
  const allowCityDressing=!residenceLocalEvidence||new URLSearchParams(location.search).get("city-dressing")!=="off";
  function frontageReady(t:CachedTile,row:ResidenceFrontageReceipt){
    const ready=(k:string)=>{
      const owner=tileCache.get(k);
      return owner?.entity.enabled===true&&owner.kind==="detail"&&owner.workerSeed===WORLD_SEED;
    };
    return row.serial===t.serial&&row.workerSeed===WORLD_SEED&&ready(row.ownerTileKey)&&ready(row.routeTileKey);
  }
  // Worker candidate is canonical-only. Certify the exact owner index on
  // receipt/serial change, not during normal per-frame geometry updates.
  const marshNativeActivation=WORLD_SEED===FOREST_BIOME_RELEASE_SEED;
  const marshProofs=new WeakMap<MarshDriftwoodCandidate,{index:object;receipt?:MarshDriftwoodReceipt}>();
  const marshCurrentSerial=(tile:Tile)=>{
    const owner=tileCache.get(tile.key);
    return owner?.kind==="detail"&&owner.workerSeed===WORLD_SEED&&owner.billboardInput&&owner.tile.size===2?owner.serial:undefined;
  };
  function marshFor(t:CachedTile,row:ForestDressingReceipt){
    const c=row.marsh;if(!marshReleaseOwner(WORLD_SEED,t.tile)||!c||!inspection||!t.entity.enabled||!t.entity.findByName("terrain")?.enabled)return;
    const index=inspectionDetail?.get(t.tile.key,t.serial);if(!index||c.owners.some(o=>{const t=tileCache.get(o.key);return !t||marshCurrentSerial(t.tile)!==o.serial;}))return;
    let proof=marshProofs.get(c);
    if(!proof||proof.index!==index){
      const frame=new LocalRenderFrame(t.tile.minX+t.tile.size/2,t.tile.minZ+t.tile.size/2);
      const receipt=certifyMarshDriftwood(t.tile,row,c,{currentSerial:marshCurrentSerial,ground(x,z){
        const at=frame.sourceToRender(x,z),g=index.support(at.x*CANONICAL_METRES_PER_SOURCE_UNIT,at.z*CANONICAL_METRES_PER_SOURCE_UNIT);
        return g&&{...g,key:t.tile.key,serial:t.serial};
      }});
      proof={index,receipt};marshProofs.set(c,proof);
    }
    return proof.receipt&&marshDriftwoodCurrent(proof.receipt,{currentSerial:marshCurrentSerial},t.tile)?proof.receipt:undefined;
  }
  const forestFungalActivation=WORLD_SEED===FOREST_BIOME_RELEASE_SEED;
  const fungalWorldKeys=new WeakMap<ForestFungalWorld,number>();let fungalWorldRevision=0;
  const fungalProofs=new WeakMap<ForestFungalCandidate,{index:object;mesh?:pc.Mesh;cutoff:number;world:ForestFungalWorld}>();
  function forestFungalFor(t:CachedTile){
    const c=fungalForestReleaseOwner(WORLD_SEED,t.tile)&&allowForestDressing&&layers.nature&&inspection&&t.entity.enabled&&t.entity.findByName("terrain")?.enabled?
      groundBillboards?.fungalReceipts(t.tile.key,t.serial):undefined;
    if(!c)return;
    const index=inspectionDetail?.get(t.tile.key,t.serial);
    const owners=c.owners.map(o=>{const row=tileCache.get(o.key);return {key:o.key,serial:row?marshCurrentSerial(row.tile)??0:0};});
    if(!index||owners.some((o,i)=>o.serial!==c.owners[i].serial))return;
    const close=t.fpsForest?.replacement,mesh=close?.enabled?(close.render?.meshInstances[0]?.mesh??undefined):undefined,cutoff=mesh?.primitive[0]?.count??0;
    let checked=fungalProofs.get(c);
    if(!checked||checked.index!==index||checked.mesh!==mesh||checked.cutoff!==cutoff){
      const frame=new LocalRenderFrame(t.tile.minX+t.tile.size/2,t.tile.minZ+t.tile.size/2);
      const world=certifyForestFungal(c,t.tile,owners,(x,z)=>{const p=frame.sourceToRender(x,z);return index.support(p.x*CANONICAL_METRES_PER_SOURCE_UNIT,p.z*CANONICAL_METRES_PER_SOURCE_UNIT);},
       id=>mesh?t.fpsForest?.trunks?.find(r=>r.id===id&&r.endIndex<=cutoff):undefined);
      checked={index,mesh,cutoff,world};fungalProofs.set(c,checked);fungalWorldKeys.set(world,++fungalWorldRevision);
    }
    return checked.world;
  }
  // Exact native owner and complete installed contact halo are required.
  // Re-certify only when one of those actual indices is replaced, not per frame.
  let orchardProof:{area:OrchardWorkArea;signature:string;rows:ReturnType<typeof certifyOrchardWorkArea>}|undefined;
  const orchardRings=new WeakMap<OrchardWorkArea,readonly string[]>();
  function orchardFor(t:CachedTile){
    const a=t.orchardWorkArea,v=inspection;
    if(!a||!v||t.tile.key!==ORCHARD_PILOT.tile||t.kind!=="detail"||t.workerSeed!==WORLD_SEED||
       !t.entity.enabled||!t.entity.findByName("structures")?.enabled)return;
    let ring=orchardRings.get(a);
    if(!ring){
      const keys=new Set<string>();
      for(const p of [...a.rows.flatMap(r=>r.samples),...a.lane]){
        const tile=inspectionTile(p.x,p.z),halo=tile&&inspectionHalo(tile);if(!halo)return;
        for(const q of halo)keys.add(q.key);
      }
      if(keys.size>15)return;
      ring=[...keys];orchardRings.set(a,ring);
    }
    const signature:string[]=[];
    for(const key of ring){const row=tileCache.get(key);
      if(!row?.entity.enabled||row.kind!=="detail"||row.workerSeed!==WORLD_SEED||!inspectionDetail?.get(key,row.serial))return;
      signature.push(key+":"+row.serial);
    }
    const stamp=signature.join("|");
    if(orchardProof?.area!==a||orchardProof.signature!==stamp)
      orchardProof={area:a,signature:stamp,rows:certifyOrchardWorkArea(a,v.frame,v.native)};
    return orchardProof.rows;
  }
  // An owner-scoped two-station dry-shore decorative pilot reuses the current
  // terrain index and themed art admission. No worker/geometry certificate edits.
  let harborProof:{tileKey:string;serial:number;index:object;rows:ReturnType<typeof certifyHarborShoreRows>}|undefined;
  function harborFor(t:CachedTile){
    const v=inspection;
    if(!v?.pose.grounded||t.kind!=="detail"||t.workerSeed!==WORLD_SEED||!t.entity.enabled||!t.entity.findByName("terrain")?.enabled)return;
    if(!harborShoreNear(WORLD_SEED,t.tile,inspectionViewPoint(v.frame,v.pose)))return;
    const index=inspectionDetail?.get(t.tile.key,t.serial);if(!index)return;
    if(harborProof?.tileKey!==t.tile.key||harborProof.serial!==t.serial||harborProof.index!==index)harborProof={tileKey:t.tile.key,serial:t.serial,index,rows:certifyHarborShoreRows(WORLD_SEED,t.tile,t.serial,index)};
    return nearHarborShoreRows(harborProof.rows,inspectionViewPoint(v.frame,v.pose));
  }
  function updateThemedExterior(enabled:boolean){
    if(harborProof&&(!enabled||!activeKeys.includes(harborProof.tileKey)||!tileCache.get(harborProof.tileKey)?.entity.enabled))harborProof=undefined;
    if(orchardProof&&(!enabled||!activeKeys.includes(ORCHARD_PILOT.tile)||!tileCache.get(ORCHARD_PILOT.tile)?.entity.enabled))orchardProof=undefined;
    const cafeFor=(t:CachedTile)=>allowCityDressing&&t.kind==="detail"&&t.cafeDressing?.length===2&&
      t.entity.findByName("closeDetail")?.enabled?t.cafeDressing:undefined;
    const forestFor=(t:CachedTile)=>allowForestDressing&&layers.nature?groundBillboards?.forestReceipts(t.tile.key,t.serial):undefined;
    const groundRoads=enabled&&roadRepresentationAtScale(scaleValueForHalfHeight(view.halfHeight))==="ground";
    const currentRoadSerial=(k:string)=>{
      const r=tileCache.get(k);
      if(r?.kind!=="detail"||r.workerSeed!==WORLD_SEED||!r.entity.enabled)return;
      // Native tracks are painted into the terrain mesh's road mask. The
      // unrelated settlement-detail layer can be absent in empty woodland.
      const terrain=r.entity.findByName("terrain") as pc.Entity|null;
      return terrain?.enabled&&terrain.render?.meshInstances.length?r.serial:undefined;
    };
    const key=enabled?activeKeys.map(k=>{
      const t=tileCache.get(k);
      if(!t?.entity.enabled||t.workerSeed!==WORLD_SEED)return "";
      const forest=forestFor(t),forestCount=forest?.length??0;
      let variants="";
      const fungal=forestFungalFor(t);if(fungal?.props.length)variants+="fungal:"+fungalWorldKeys.get(fungal)+":";
      if(forest)for(const [i,row] of forest.entries())if(marshFor(t,row))variants+="marsh:"+i+"|";
      if(groundRoads&&forest?.some(row=>row.verge)&&currentRoadSerial(t.tile.key)===t.serial)for(const [i,row] of forest.entries()){
        if(!row.verge)continue;
        const verge=visibleForestVerge(row.verge,true,currentRoadSerial);
        if(verge)variants+=i+":"+verge.model+":"+verge.variant+"|";
      }
      const mask=allowCityDressing?t.frontageDressing?.reduce((n,row,i)=>frontageReady(t,row)?n|(1<<i):n,0)??0:0;
      const cafe=Boolean(cafeFor(t)), orchard=orchardFor(t)?.length??0, harbor=harborShoreRowMask(harborFor(t)??[]);
      return (allowMarketDressing&&t.marketDressing?.length)||t.poiDressing?.length||t.streetDressing?.length||
        forestCount||fungal?.props.length||mask||cafe||orchard||harbor||(allowCityDressing&&t.civicDressing?.length)?t.serial+":"+forestCount+":"+mask+":"+variants+":"+Number(cafe)+":"+orchard+":"+harbor:"";
    }).filter(Boolean).join(","):"";
    if(themedExteriorKey===key)return exteriorThemedSources;
    themedExteriorKey=key;
    exteriorThemedSources=key?activeKeys.flatMap(k=>{
      const t=tileCache.get(k);
      if(!t?.entity.enabled||t.workerSeed!==WORLD_SEED)return [];
      const currentSeed=t.workerSeed, fungal=forestFungalFor(t);
      const props:ThemedWorldSource["props"]=[
        ...(fungal?.props??[]),
        ...(allowMarketDressing?t.marketDressing??[]:[]).map(row=>({
          id:row.id,art:{family:"market" as const,kind:row.kind,variant:row.variant},
          x:row.x,z:row.z,y:row.y+marketPropRecipe(row.kind,row.variant).sizeM[1]*.5,yaw:row.yaw,
        })),
        ...(forestFor(t)??[]).map(row=>{
          const model=row.verge&&groundRoads&&currentRoadSerial(t.tile.key)===t.serial?
            visibleForestVerge(row.verge,true,currentRoadSerial)??row:row;
          const marsh=marshFor(t,row);
          return {id:row.id,art:{family:"natural" as const,kind:model.model,variant:model.variant},x:row.x,z:row.z,
            y:medievalWorldPropRenderCenterY(row.y,model.model,model.variant),yaw:row.yaw,...(marsh?{marshReplacement:{y:marsh.y,owner:marsh.owner,serial:t.serial,wetness:marsh.wetness}}:{})};
        }),
        ...(allowCityDressing?t.civicDressing??[]:[]).map(row=>({id:row.id,art:row.model,x:row.x,y:row.y,z:row.z,yaw:row.yaw})),
        ...(cafeFor(t)??[]),
        ...(harborFor(t)??[]),
        ...(orchardFor(t)??[]).map(({id,art,x,y,z,yaw})=>({id,art,x,y,z,yaw})),
        ...(allowCityDressing?t.frontageDressing??[]:[]).filter(row=>frontageReady(t,row))
          .map(row=>({id:row.id,art:row.art,x:row.x,y:row.y,z:row.z,yaw:row.yaw})),
        ...(t.streetDressing??[]).map(row=>({
          id:row.id,art:row.model,x:row.x,z:row.z,
          y:row.y+streetDressingModelSize(row.model)[1]*.5,
          yaw:row.yaw,
        })),
        ...(t.poiDressing??[]).map(row=>nativePoiRenderProp(row,currentSeed,k,t.serial)),
      ];
      return props.length?[{id:"exterior/"+k,serial:t.serial,props,fungalLights:fungal?.lights}]:[];
    }):[];
    return exteriorThemedSources;
  }
  let outwardMineCache:{scope:MineLookoutScope;exterior:readonly ThemedWorldSource[];outward:readonly ThemedWorldSource[]}|undefined;
  function updateThemedWorld(){
    const draw=currentCaveDraw(inspection?.frame);
    const underground=Boolean(draw?.open&&draw.motion?.currentSide()==="underground");
    const tower=!underground?verifiedBorderTowerSource():undefined;
    const source=underground?verifiedOpenUndergroundSource(draw):verifiedOpenResidenceSource()??tower;
    if(!underground)cachedCaveThemed=undefined;
    if(source!==residenceSourceRoster[0])residenceSourceRoster=source?[source]:[];
    const inside=Boolean(source)||underground;
    const close=ready&&projectionTransition<=.001&&!bridgeInspectionAngle&&tileLayerVisible("closeDetail")&&view.halfHeight*CANONICAL_METRES_PER_SOURCE_UNIT<=90;
    const lookout=underground&&currentMineLookout();
    let sources:readonly ThemedWorldSource[];
    if(lookout){
      const exterior=updateThemedExterior(Boolean(close));
      if(!outwardMineCache||outwardMineCache.scope!==lookout||outwardMineCache.exterior!==exterior)
        outwardMineCache={scope:lookout,exterior,outward:mineLookoutExterior(lookout,exterior)};
      sources=[...residenceSourceRoster,...outwardMineCache.outward];
    }else{
      outwardMineCache=undefined;
      sources=tower&&source===tower?[...residenceSourceRoster,...updateThemedExterior(Boolean(close))]:inside?residenceSourceRoster:updateThemedExterior(Boolean(close));
    }
    if(sources.length&&!themedRequested){
      themedRequested=true;
      void import("./themed-world-scene.ts").then(({createThemedWorldScene})=>{
        themedScene=createThemedWorldScene(app,flatRoot,renderFrame,bytes=>{
          if(uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return false;
          const m=terrainAdmissionEstimate();
          if(!streamingMemoryReservationFits(m.cpuBytes,m.gpuBytes,bytes,streamingBudget))return false;
          uploadsThisFrame++;
          maxUploadsPerFrame=Math.max(maxUploadsPerFrame,uploadsThisFrame);
          return true;
        });
      }).catch(error=>{console.warn("Themed objects unavailable",error);});
    }
    themedScene?.update(sources,inspection?inspectionViewPoint(inspection.frame,inspection.pose):view,graphicsPreferences.quality,
      uploadsThisFrame<streamingBudget.maxUploadsPerFrame);
    syncFungalGround();
    // Every physically admitted lamp in an ordinary open home owns its
    // own bounded reflected room volume. The active room no longer gates
    // visible adjacent rooms. Caches rebuild only for lamp state/owner/rebase.
    const activeLamp=themedScene?.activeResidenceLightId(),house=residenceDraw;
    const allHome=!underground&&source?.wholeHomeLights&&house?.themed===source&&themedScene;
    const allIds=allHome?new Set(themedScene?.activeResidenceLightIds()??[]):undefined;
    const allLamps=allIds?source!.props.filter(p=>allIds.has(p.id)&&p.residenceLight?.enabled!==false).sort((a,b)=>a.id.localeCompare(b.id)):[];
    const primaryCurrent=!underground&&source?.residenceLightRoom&&house?.themed===source&&activeLamp?source.props.find(p=>p.id===activeLamp&&p.residenceLight?.roomKey===source.residenceLightRoom&&p.residenceLight?.enabled!==false):undefined;
    const lamp=allHome?allLamps[0]:primaryCurrent;
    const bounceRoster=lamp&&source&&themedScene&&!allHome?{source,presented:themedScene.presentedIds()}:undefined;
    const rosterKey=allHome?allLamps.map(p=>[p.id,p.x,p.y,p.z].join(":")).join("|"):lamp?roomBounceRoster(lamp,bounceRoster).map(p=>[p.id,p.x,p.y,p.z].join(":")).join("|"):"";
    const key=lamp&&house?house.serial+":"+lamp.id+":"+renderFrame.stats.rebases+":"+rosterKey:"";
    if(key!==bounceKey&&homeInteriorSurfaceMaterial){
      bounceKey=key;
      const nativeOwner=house&&tileCache.get(house.key),packet=house?.homeResidentPacket;
      const nativeSource=house&&nativeOwner?.entity.enabled&&nativeOwner.serial===house.serial&&nativeOwner.workerSeed===WORLD_SEED?nativeOwner.residenceInteriorSources?.find(s=>s.interiorId===house.id&&s.keepInteriorPilot):undefined;
      const fills=house&&allHome?allLamps.map(p=>roomBounce(house,house.id,p,renderFrame)).filter((p):p is RoomBounce=>!!p):[];
      const fill=allHome?(fills.length?{...fills[0],otherRooms:fills.slice(1)}:undefined):house&&lamp?roomBounce(house,house.id,lamp,renderFrame,packet&&nativeSource&&packet.tileKey===house.key?{packet,source:nativeSource}:undefined,bounceRoster):undefined;
      bounceReceipt=fill&&house&&lamp?.residenceLight?{id:lamp.id,roomKey:lamp.residenceLight.roomKey,owner:house.id}:undefined;
      applyResidenceBounce(homeInteriorSurfaceMaterial,fill);
      propRoomBounce=fill;
    }
    const open=residenceOpenDraw,viewer=inspection,tile=house&&tileCache.get(house.key);
    // Only current installed native wall ownership can receive the original
    // lamp's bounded reflected term. No extra draw or retained scene mesh.
    const wallOwner=house&&lamp&&source===house.themed&&viewer&&open?.frame===viewer.frame&&open.id===house.id&&open.key===house.key&&open.serial===house.serial&&
      tile?.entity.enabled&&tile.serial===house.serial&&tile.workerSeed===WORLD_SEED&&house.homeResidentPacket?.tileKey===house.key&&projectionTransition<=.001?
      tile.residenceInteriorSources?.find(s=>s.interiorId===house.id):undefined;
    const wallFill=house&&nativeMasonryOwnerExclusive(wallOwner,tile?.residenceInteriorSources)?nativeMasonryBounce(wallOwner,house.id,propRoomBounce):undefined;
    const wallEntity=wallFill&&tile?.entity.findByName("structures") as pc.Entity|undefined;
    const wallMesh=wallEntity?.enabled&&wallEntity.render?.enabled?wallEntity.render.meshInstances[0]:undefined;
    const wallInstance=wallMesh?.visible&&wallMesh.node===wallEntity&&wallMesh.material===worldMaterial&&(wallMesh.mesh?.primitive[0]?.count??0)>0?wallMesh:undefined;
    const wallKey=wallInstance?bounceKey:"";
    if(wallInstance!==nativeMasonryInstance||wallKey!==nativeMasonryKey){
      if(nativeMasonryInstance&&nativeMasonryInstance!==wallInstance)applyNativeMasonryBounce(nativeMasonryInstance,undefined);
      if(wallInstance)applyNativeMasonryBounce(wallInstance,wallFill||undefined);
      nativeMasonryInstance=wallInstance;nativeMasonryKey=wallKey;
    }
    // Real current opened home, current room and native emitted glass only.
    // Independent of lamp power.
    const aperture=!underground&&house?.entity.enabled&&viewer&&projectionTransition<=.001&&open?.frame===viewer.frame&&open.id===house.id&&open.key===house.key&&open.serial===house.serial&&tile?.entity.enabled&&tile.serial===house.serial&&tile.workerSeed===WORLD_SEED&&tile.entity.findByName("residenceGlass")?.enabled?
      tile.residenceInteriorSources?.find(s=>s.interiorId===house.id&&(s.hasWindowOpenings||s.hasUpperLeftWindowOpenings)):undefined;
    const point=aperture&&viewer&&inspectionViewPoint(viewer.frame,viewer.pose),local=point&&house&&viewer?house.placement.fromWorld({...point,y:viewer.pose.feet.y}):undefined;
    const room=local&&house?.dressingStream?.activeRoom(local,false);
    const seconds=point?localSecondOfDay(simulation.tick,flatToLonLat(point.x,point.z).lon):0;
    const light=displayedDaylight,q=(n:number)=>Math.round(n*32)/32;
    const skyStrength=light&&!isNightSecond(seconds)?q(light.daylight):0,sky=light?light.sky.map(q) as [number,number,number]:[0,0,0] as const;
    const nativeGlassVisible=aperture?chateauInstalledGlassVisible(tile?.entity.findByName("residenceGlass") as pc.Entity|undefined,residenceGlassMaterial):false;
    const skyKey=aperture&&house&&room&&skyStrength>0&&(!aperture.chateauInteriorPilot||nativeGlassVisible)?house.serial+":"+room+":"+renderFrame.stats.rebases+":"+skyStrength+":"+sky.join(",")+":"+Number(nativeGlassVisible):"";
    if(skyKey!==windowSkyKey&&homeInteriorSurfaceMaterial){windowSkyKey=skyKey;
      propWindowSky=skyKey&&house&&aperture?residenceWindowSky(house,aperture,room,renderFrame,skyStrength,sky,true,tile?{seed:WORLD_SEED,tile:tile.tile,serial:tile.serial,drawSerial:house.serial,glassVisible:nativeGlassVisible}:undefined):undefined;
      applyResidenceWindowSky(homeInteriorSurfaceMaterial,propWindowSky);
    }
    const contactSource=propWindowSky&&local&&house?.homeResidentPacket&&source&&house.themed===source&&tile&&themedScene?source:undefined;
    const contactKey=contactSource&&local?skyKey+":"+themedScene!.residenceShadowRevision()+":"+Math.floor(local.acrossM)+":"+Math.floor(local.inwardM):"";
    if(homeInteriorSurfaceMaterial&&(contactKey!==windowContactKey||contactSource!==windowContactSource)){
      windowContactKey=contactKey;windowContactSource=contactSource;
      const shadows=contactSource&&propWindowSky&&house?.homeResidentPacket&&tile&&local?windowContactShadows(house.homeResidentPacket,tile.tile,contactSource,propWindowSky,themedScene!.residenceShadowRows(contactSource),local):[];
      windowContactSlots=shadows;applyWindowContact(homeInteriorSurfaceMaterial,shadows);
      windowContactReceipt=shadows.length&&propWindowSky?{owner:propWindowSky.owner,room:propWindowSky.room,ids:shadows.map(s=>s.id)}:undefined;
    }
    // A real, currently sun-facing native aperture may authorize at most the
    // nearby admitted furniture subset to reuse its existing mesh as a shadow
    // caster. A shaded room still has only the small diffuse contact term.
    const directSource=contactSource&&propWindowSky&&nativeGlassVisible&&fpsCaster.kind==="sun"&&skyStrength>0&&sun.light?.enabled&&sun.light.castShadows&&sun.light.intensity>0?contactSource:undefined;
    const sunUp=directSource&&sun.up;
    const towardSun=propWindowSky&&sunUp?[(sunUp.x*propWindowSky.across[0]+sunUp.z*propWindowSky.across[2])/CANONICAL_METRES_PER_SOURCE_UNIT,sunUp.y,(sunUp.x*propWindowSky.inward[0]+sunUp.z*propWindowSky.inward[2])/CANONICAL_METRES_PER_SOURCE_UNIT] as const:undefined;
    const directionKey=directSource&&towardSun?contactKey+":"+towardSun.map(n=>Math.round(n*64)).join(","):"";
    if(directionKey!==windowDirectionKey||directSource!==windowDirectionSource){
      windowDirectionKey=directionKey;windowDirectionSource=directSource;
      windowDirectIds=directSource&&propWindowSky&&towardSun&&house?.homeResidentPacket&&themedScene?windowDirectShadowIds(house.homeResidentPacket,directSource,directSource,propWindowSky,windowContactSlots,themedScene.residenceShadowRows(directSource),towardSun,true):[];
    }
    // Cheap contact depth only for the currently admitted native enclosed props.
    // Window/direct-caster IDs retain only a weaker fake ground cue, never two full-strength effects.
    const cueLocal=viewer&&source&&themedScene&&projectionTransition<=.001?
      (underground&&draw&&cachedCaveThemed?.source===source?draw.packet.local(viewer.pose.feet):
       !underground&&house?.themed===source&&house.homeResidentPacket&&tile&&source.residenceLightRoom?
       house.placement.fromWorld({...inspectionViewPoint(viewer.frame,viewer.pose),y:viewer.pose.feet.y}):undefined):undefined;
    if(cueLocal&&source&&themedScene){
      const softIds=new Set([...windowContactSlots.map(s=>s.id),...windowDirectIds]);
      const grid=(n:number)=>Math.floor(n*2),cueKey=[source.id,source.serial,source.residenceLightRoom??cachedCaveThemed?.id,
        themedScene.residenceShadowRevision(),grid(cueLocal.acrossM),grid(cueLocal.inwardM),grid("aboveFloorM" in cueLocal?cueLocal.aboveFloorM:cueLocal.feetHeightM),[...softIds].sort().join(","),renderFrame.stats.rebases].join(":");
      if(contactCueSource!==source||contactCueKey!==cueKey){
        contactCueSource=source;contactCueKey=cueKey;const selected=themedScene.presentedIds();
        contactCueRows=underground&&draw&&cachedCaveThemed?.source===source?
          draw.packet.contactCues(WORLD_SEED,draw.themedSection,cachedCaveThemed.stamp,source,selected,draw.packet.local(viewer!.pose.feet)):
          !underground&&"aboveFloorM" in cueLocal&&house?.themed===source&&house.homeResidentPacket&&tile&&source.residenceLightRoom?
          residenceContactPatches(house.homeResidentPacket,tile.tile,source,{owner:house.id,tileKey:house.key,serial:house.serial,open:true,roomKey:source.residenceLightRoom,presentedIds:selected,softIds},cueLocal):[];
      }
      if(contactCueRows.length&&!contactScene)contactScene=createEnclosedContactScene(app,flatRoot,bytes=>{
        if(uploadsThisFrame>=streamingBudget.maxUploadsPerFrame)return false;
        const m=terrainAdmissionEstimate();
        if(!streamingMemoryReservationFits(m.cpuBytes,m.gpuBytes,bytes,streamingBudget))return false;
        caveDidUpload();return true;
      },delta=>{cachedGeometryBytes=Math.max(0,cachedGeometryBytes+delta);});
      contactScene?.update(contactCueRows,renderFrame,contactCueKey);
    }else{contactCueSource=undefined;contactCueKey="";contactCueRows=[];contactScene?.hide();}
    themedScene?.setResidenceDirectionalShadows(directSource,windowDirectIds);
    themedScene?.setResidencePropBounce(lamp||propWindowSky?source:undefined,propRoomBounce,propWindowSky);
  }

  let billboardSelectionKey="", billboardTiles:readonly BillboardInput[]=[];
  const currentWarmBillboard=(tile:Tile)=>{
    const owner=tileCache.get(tile.key),input=owner?.billboardInput;
    return owner?.kind==="detail"&&owner.workerSeed===WORLD_SEED&&input&&owner.serial===input.serial&&
      input.tile.key===tile.key&&input.tile.level===tile.level&&input.tile.x===tile.x&&input.tile.z===tile.z&&
      input.tile.minX===tile.minX&&input.tile.minZ===tile.minZ&&input.tile.size===tile.size?input:undefined;
  };
  const billboardWarmContext:BillboardWarmContext={
    current:currentWarmBillboard,neighbor(level,x,z){try{return currentWarmBillboard(tileAt(level,x,z));}catch{return undefined;}},
    live:()=>!document.hidden&&!inspection&&!deepSurfacePaused&&ready&&layers.nature&&projectionTransition<=.001&&!bridgeInspectionAngle&&
      !captureStreamingQuiesced&&rendererState.phase!=="lost"&&isHeroScale(view.halfHeight)&&!!camera.camera&&camera.camera.projection!==pc.PROJECTION_PERSPECTIVE,
    spare:()=>!selectionDirty&&coverageComplete&&!lodTransition&&pending.size===0&&inFlight===0&&uploads.length===0&&
      !residentQueries.busy&&residentBatches.size===0&&residentRunningWorkers()===0&&measuredStreamingFps>=30,
    fits:extra=>combinedResourcePressureBytes()+extra<=streamingBudget.cacheTrimStartBytes*.85,
  };
  const dismissWarmBillboards=()=>{if(document.hidden)releaseBillboardWarm();};
  document.addEventListener("visibilitychange",dismissWarmBillboards);
  app.once("destroy",()=>document.removeEventListener("visibilitychange",dismissWarmBillboards));
  let inspectionNavigationHud:ReturnType<typeof mountInspectionHud>|undefined;
  app.on("update", (dt: number) => {
    syncGameplayGate();
    if (rendererState.phase === "lost") {npcVoice.pause();cancelNpcOffer();return;}
    prepareInspectionFrame(dt);
    vrInspection?.sync();
    if(inspection){
      inspectionNavigationHud??=mountInspectionHud(WORLD_SEED);
      inspectionNavigationHud.update(inspection.frame,inspection.pose);
    }else inspectionNavigationHud?.hide();
    const underground=inspection&&currentCaveDraw(inspection.frame);
    const physicallyInside=Boolean(underground?.open&&underground.motion?.currentSide()==="underground");
    const wasDeep=deepSurfacePaused;
    deepSurfacePaused=pauseSurfacePresentation(physicallyInside,
      physicallyInside&&inspection&&underground?underground.packet.local(inspection.pose.feet).inwardM:NaN,
      underground?.surfaceEntranceEndM,deepSurfacePaused);
    const cpuUpdateStarted = performance.now();
    cpuFrameStartedAt = cpuUpdateStarted;
    // Adaptive resolution: average the frame time, decide every couple of seconds.
    resolutionFrames++; resolutionSeconds += dt;
    if (resolutionSeconds >= RESOLUTION_DECISION_SECONDS) {
      // Adaptive resolution protects frame rate during play, but an evidence
      // capture must show the native picture, so a pin (never set by gameplay)
      // overrides the decision.
      const ratio = evidenceRenderScale ?? fixedGraphicsRatio(graphicsPreferences.quality, devicePixelRatio) ??
        nextPixelRatio(app.graphicsDevice.maxPixelRatio, resolutionSeconds * 1000 / resolutionFrames, devicePixelRatio || 1);
      applyGraphicsRatio(ratio);
      resolutionFrames = 0; resolutionSeconds = 0;
    }
    const now = Date.now(),
      realSecond = Math.floor(now / 1000);
    // Deterministic evidence clock: only ever set by the screenshot tool through
    // an explicit debug hook, never by gameplay. It pins Fantasy Time so terrain
    // and lighting evidence cannot be captured at an unreadable hour.
    const simulationTick = effectiveTick(now);
    if(ready&&!deepSurfacePaused)updateWilderness(view.x,view.z,view.halfHeight,scaleValueForHalfHeight(view.halfHeight),projectionTransition,projectTransportGround);
    const smokeHalfHeightM=view.halfHeight*CANONICAL_METRES_PER_SOURCE_UNIT;
    const smokeSeconds=performance.now()/1000,smokePhase=Math.floor(smokeSeconds*15);
    // One shared, continuous breeze phase for every foliage surface (tree canopies
    // and the grass/shrub billboards), so nothing snaps at any clock wrap.
    if(!deepSurfacePaused&&animatedLeafyCardMaterial){
      const phase=fpsLeafyPhaseOverride??leafSwayPhaseOverride;
      fpsLeafyWindClock.set(phase===null?leafyWindClock(smokeSeconds):[phase,phase*1.7]);
      animatedLeafyCardMaterial.setParameter("fpsLeafyWindClock",fpsLeafyWindClock);
    }
    if (!deepSurfacePaused&&foliageMaterial) foliageMaterial.setParameter("leafSwayPhase", leafSwayPhaseOverride ?? windPhase(smokeSeconds));
    if (!deepSurfacePaused&&woodlandCardMaterial) woodlandCardMaterial.setParameter("leafSwayPhase", leafSwayPhaseOverride ?? windPhase(smokeSeconds));
    if(!deepSurfacePaused && ready && projectionTransition<=.001 && tileLayerVisible("detail") && smokeHalfHeightM<=CHIMNEY_SMOKE_LIMITS.halfHeightM){
      if(lastSmokeSelection!==smokePhase){
        lastSmokeSelection=smokePhase;
        smokeMouths=chimneyMouthsInView(activeKeys.flatMap(key=>{
          const tile=tileCache.get(key);
          return tile?.entity.enabled?tile.chimneyMouths??[]:[];
        }),view.x,view.z,smokeHalfHeightM);
      }
      if(smokeMouths.length&&!smokeRequested){
        smokeRequested=true;
        void import("./chimney-smoke-scene.ts").then(({createChimneySmokeScene})=>{
          smokeScene=createChimneySmokeScene(app,flatRoot,camera,renderFrame);
        }).catch(error=>console.warn("Chimney smoke could not be displayed",error));
      }
    }else if(smokeMouths.length){smokeMouths=[];lastSmokeSelection=-1;}
    smokeScene?.update(smokeMouths,smokeSeconds);
    const rabbitHalfHeightM = view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT,
      rabbitDetail = !deepSurfacePaused && ready && layers.nature && projectionTransition <= 0.001 && rabbitHalfHeightM < 80;
    const spritesVisible=rabbitDetail&&isHeroScale(view.halfHeight)&&!bridgeInspectionAngle;
    const billboardKey=spritesVisible?activeKeys.map(k=>tileCache.get(k)?.billboardInput?.serial??0).join(","):"";
    if(billboardKey!==billboardSelectionKey){
      billboardSelectionKey=billboardKey;
      billboardTiles=spritesVisible?activeKeys.flatMap(k=>{
        const t=tileCache.get(k);
        return t?.entity.enabled&&t.billboardInput?[t.billboardInput]:[];
      }):[];
    }
    if(spritesVisible&&!groundBillboardRequested){
      groundBillboardRequested=true;
      const grassDriver=import("./grass-preview-driver.ts");
      void grassDriver.then(({createGroundBillboardDriver})=>{
        groundBillboards=createGroundBillboardDriver(app,flatRoot,renderFrame,grassPreview);
        billboardWarmBytes=groundBillboards.warmBytes;releaseBillboardWarm=groundBillboards.clearWarm;
      }).catch(error=>console.warn("Decorative vegetation could not be displayed",error));
    }
    groundBillboards?.update(spritesVisible,billboardTiles,camera,performance.now()/1000,daylightTintUniform,inspection?inspectionViewPoint(inspection.frame,inspection.pose):{x:view.x,z:view.z},grassMoon,updateForestDemand(), !inspection?billboardWarmContext:undefined);
    const cropsVisible=!deepSurfacePaused&&ready&&projectionTransition<=.001&&!bridgeInspectionAngle&&
      tileLayerVisible("detail")&&rabbitHalfHeightM<=FIELD_CROP_CLOSE_M;
    const cropTileKey=cropsVisible?activeKeys.map(k=>{const t=tileCache.get(k);return t?.entity.enabled&&t.fieldCropFields?t.serial:0;})
      .filter(serial=>serial!==0).join(","):"";
    if(cropTileKey!==cropKey){
      cropKey=cropTileKey;
      cropTiles=cropsVisible?activeKeys.flatMap(k=>{
        const t=tileCache.get(k);return t?.entity.enabled&&t.fieldCropFields?[{serial:t.serial,receipts:t.fieldCropFields}]:[];
      }):[];
    }
    if(cropTiles.length&&!cropRequested){
      cropRequested=true;
      void import("./field-crop-scene.ts").then(({createFieldCropScene})=>{fieldCrops=createFieldCropScene(app,flatRoot,renderFrame);})
        .catch(error=>console.warn("Field crop cards could not be displayed",error));
    }
    fieldCrops?.update(cropsVisible,cropTiles,inspection?inspectionViewPoint(inspection.frame,inspection.pose):view,camera,daylightTintUniform);
    // Once the close camera is ready, the geometric margin counts even if
    // scenery hides an animal or the nature layer is switched off.
    const animalView = inspection ? inspectionViewPoint(inspection.frame, inspection.pose) : view;
    const inspectionFocus = !deepSurfacePaused && inspection && (animalFocusPreview || focusPreviewReady) &&
      !document.hidden && ready && !handoffWaitingForDestination && projectionTransition <= .001
      ? inspectionGroundFocus(inspection.frame, inspection.pose, view.aspect, movementFocusBuffer, inspection.touch)
      : undefined;
    const animalFocus = !deepSurfacePaused && animalFocusPreview && !document.hidden && ready &&
      !handoffWaitingForDestination && projectionTransition <= .001 && rabbitHalfHeightM < 80
      ? inspection ? inspectionFocus : (() => {
          const { shiftM, shape } = cameraFocusGeometry(view, movementFocusBuffer);
          const shift = shiftM / CANONICAL_METRES_PER_SOURCE_UNIT;
          return { x: view.x + Math.sin(view.yaw) * shift, z: view.z + Math.cos(view.yaw) * shift, shape };
        })() : undefined;
    const proximity=inspection&&inspection.pose.grounded&&!deepSurfacePaused&&!document.hidden&&ready&&!residenceOpenDraw&&!currentCaveDraw(inspection.frame)?.open
      ? wildlifeNativeProximity(inspection.frame,inspection.native,inspection.pose):undefined;
    const react:import("./wildlife-player-proximity.ts").WildlifeReactionResolver=(species,code,base)=>wildlifeReaction.resolve(species,code,base,simulationTick,proximity);
    const attentionSession=proximity?inspection:undefined,attentionNow=performance.now();
    const actualGaze=(species:"gazelle"|"wolf"|"rabbit"|"bird",code:string,position:CanonicalPosition,bearingRad:number,ms=attentionNow)=>
      animalSceneAttention.resolve(attentionSession,ms,species,code,position,bearingRad,species==="wolf"?.68:species==="rabbit"?.25:species==="bird"?.16:1.15,species==="wolf"?17:species==="rabbit"?9:species==="bird"?11:15);
    wolfGame?.paint(rabbitDetail,animalView.x,animalView.z,rabbitHalfHeightM,simulationTick,
      tile=>tileCache.get(tile.key)?.entity.enabled===true,animalFocus,react,(code,position,bearing)=>actualGaze("wolf",code,position,bearing));
    if(ready&&!eagleRequested&&eagleAtlasProof){
      eagleRequested=true;
      void import("./highland-eagle-scene.ts").then(({createHighlandEagleScene,resolveFixedNativeAtlasEagle})=>{
        eagleAuthority=resolveFixedNativeAtlasEagle(WORLD_SEED);
        if(eagleAuthority)eagleScene=createHighlandEagleScene(app,flatRoot,renderFrame,eagleAuthority);
      }).catch(error=>console.warn("Highland eagle could not be displayed",error));
    }
    if(eagleScene&&eagleAuthority){
      const rim=eagleAuthority.cliff.rim, p=renderFrame.sourceToRender(rim.x,rim.z), q=renderFrame.sourceToRender(view.x,view.z),
        within=Math.hypot(p.x-q.x,p.z-q.z)*CANONICAL_METRES_PER_SOURCE_UNIT;
      const show=rabbitDetail&&within<100&&eagleNativeSupportMatch===true&&tileCache.has(eagleAuthority.supportKey);
      eagleScene.update(show,rabbitHalfHeightM<=10?"hero":"close",simulationTick,animalFocus);
    }
    const crowNear=rabbitDetail&&crowReceipts!==null&&
      Math.hypot(view.x-crowCenterX,view.z-crowCenterZ)*CANONICAL_METRES_PER_SOURCE_UNIT<135;
    if(crowNear&&!crowRequested){
      crowRequested=true;
      void Promise.all([import("./conifer-crow-atlas.ts"),import("./conifer-crow-scene.ts")])
        .then(([atlas,scene])=>{
          crowAuthority=atlas.resolveConiferCrowAtlas(WORLD_SEED);
          if(crowAuthority)crowScene=scene.createConiferCrowScene(app,flatRoot,renderFrame,WORLD_SEED,crowAuthority.routes);
        }).catch(error=>console.warn("Conifer crow scene could not be displayed",error));
    }
    if(crowScene)crowScene.update(crowNear,rabbitHalfHeightM<=10?"hero":"close",simulationTick,p=>{
      const {x,z}=lonLatToSource(p.lon,p.lat);
      // Finest *enabled* owner at this zoom. Both 2- and 4-unit
      // native detail meshes are separately covered by the atlas.
      const fine=tileForPosition(x,z), parent=tileForPosition(x,z,16);
      const shown=tileCache.get(fine.key)?.entity.enabled?fine:parent;
      return tileCache.get(shown.key)?.entity.enabled===true&&crowReceipts?.allows(shown.key)===true;
    });
    if ((rabbitDetail || animalFocus) && !rabbitSceneRequested) {
      rabbitSceneRequested = true;
      void import("./rabbit-scene.ts").then(({ createRabbitScene }) => createRabbitScene(app, flatRoot, renderFrame, animalFocusPreview,()=>wolfGame?.rabbits))
        .then(scene => { rabbitScene = scene; })
        .catch(error => console.warn("Wild rabbits could not be displayed", error));
    }
    const gazelleDetail = rabbitDetail && rabbitHalfHeightM < 70;
    const gazelleFocus = rabbitHalfHeightM < 70 ? animalFocus : undefined;
    if ((gazelleDetail || gazelleFocus) && !gazelleSceneRequested) {
      gazelleSceneRequested = true;
      void import("./gazelle-scene.ts").then(({ createGazelleScene }) => {
        gazelleScene = createGazelleScene(app,flatRoot,renderFrame);
      }).catch(error => console.warn("Wild gazelles could not be displayed",error));
    }
    gazelleScene?.update(gazelleDetail,animalView.x,animalView.z,rabbitHalfHeightM,simulationTick,gazelleFocus,react,actualGaze);
    rabbitScene?.update(rabbitDetail,animalView.x,animalView.z,rabbitHalfHeightM,simulationTick,gazelleScene?.supplementalRabbits(),animalFocus,react,rabbit=>actualGaze("rabbit",rabbit.code,rabbit.position,(180-rabbit.yaw)*Math.PI/180));
    // Feed may observe a close view while it is being prepared, but scene
    // publication waits for normal terrain readiness and its presentation gate.
    dogGameFeed?.focus(animalView.x,animalView.z,!deepSurfacePaused&&projectionTransition<=.001?rabbitHalfHeightM:Infinity,simulationTick);
    const dogFocus=rabbitHalfHeightM<35?animalFocus:undefined;
    if((rabbitDetail||dogFocus)&&dogGameFeed&&!captureStreamingQuiesced)
      dogGameFeed.recoverWarm(performance.now(),key=>tileCache.get(key),
        ()=>combinedResourcePressureBytes()+1024*1024<streamingBudget.combinedBytes);
    const dogRoutes=(rabbitDetail||dogFocus)?dogGameFeed?.routes:undefined;
    if(dogRoutes?.length&&!dogSceneRequested){
      dogSceneRequested=true;
      void import("./domestic-dog-scene.ts").then(({createDomesticDogScene})=>{
        dogScene=createDomesticDogScene(app,flatRoot,renderFrame);
      }).catch(error=>console.warn("Owned dogs could not be displayed",error));
    }
    if(dogScene){
      const scaled=Math.max(0,((now-clock.epoch)/1000)*TIME_SCALE);
      const fraction=evidenceTickPinned===undefined&&!animalFocusPreview?scaled-Math.floor(scaled):0;
      dogScene.update(dogRoutes??emptyDogRoutes,animalView.x,animalView.z,rabbitHalfHeightM,simulationTick,fraction,dogFocus,rabbitDetail,attentionSession?{
        nowMs:attentionNow,resolve:q=>animalSceneAttention.prepare(attentionSession,attentionNow,
          {...sourceToLonLat(q.source.x,q.source.z),elevation:q.feetElevationM},q.eyeElevationM-q.feetElevationM,q.rangeM),
        patrolInstalled:receipt=>{
          const session=attentionSession;
          if(!session||inspection!==session||!dogGameFeed?.routes.includes(receipt)||!receipt.dog.lane.length)return false;
          const tiles=requiredDogSceneTiles(receipt.dog.lane[0]);
          if(tiles.length!==9)return false;
          const rows=tiles.map(t=>tileCache.get(t.key));
          if(rows.some((row,i)=>!row||row.tile.key!==tiles[i].key||row.kind!=="detail"||row.workerSeed!==WORLD_SEED||
            !row.entity.enabled||!inspectionDetail?.get(row.tile.key,row.serial)))return false;
          const raised=receipt.supportOffsetM>0;
          if(raised&&(!layers.structures||rows.some(row=>{const structure=row!.entity.findByName("structures");return structure&&!structure.enabled;})))return false;
          const clearanceTiles=raised?raisedDogClearanceTiles(receipt):tiles;
          if(clearanceTiles.length<9||clearanceTiles.length>16)return false;
          const clearanceRows=raised?clearanceTiles.map(t=>tileCache.get(t.key)):rows;
          if(raised&&clearanceRows.some((row,i)=>!row||row.tile.key!==clearanceTiles[i].key||row.kind!=="detail"||row.workerSeed!==WORLD_SEED||
            !row.entity.enabled||!inspectionDetail?.get(row.tile.key,row.serial)))return false;
          const serials=clearanceRows.map(row=>`${row!.tile.key}/${row!.serial}`).join("/"),prior=patrolSupport.get(receipt);
          if(prior?.session===session&&prior.serials===serials&&attentionNow-prior.at<200)return prior.clear;
          if(raised&&!raisedDogSupport(receipt,session,attentionNow,rows.map(row=>row!),row=>{
            const live=tileCache.get(row.tile.key);
            return live?.serial===row.serial&&live.entity.enabled?surveyWarmDogTile(live,[receipt.dog.lane[0]]):null;
          }))return false;
          // No new terrain or path generation: confirm the same native, installed
          // floor and swept clearance for every already-certified lane segment.
          const clear=installedDogPatrolClear(receipt,session.frame,session.native,raised);
          patrolSupport.set(receipt,{session,serials,at:attentionNow,clear});return clear;
        },
        onBark:event=>{if(proximity){
          const dog={...sourceToLonLat(event.dog.source.x,event.dog.source.z),elevation:event.dog.feetElevationM};
          dogBarkAudio.play(attentionNow,greatCircleDistance(proximity.player,dog),true);
          debugLog.record("owned-dog-bark");
        }}
      }:undefined);
    }
    const duckHalfHeightM = view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT,
      duckDetail = !deepSurfacePaused && ready && layers.nature && projectionTransition <= 0.001 && duckHalfHeightM < 80;
    if ((duckDetail || animalFocus) && !duckSceneRequested) {
      duckSceneRequested = true;
      void import("./wild-duck-scene.ts").then(({ createWildDuckScene }) => {
        duckScene = createWildDuckScene(app, flatRoot, renderFrame);
      }).catch(error => console.warn("Wild ducks could not be displayed", error));
    }
    duckScene?.update(duckDetail, animalView.x, animalView.z, duckHalfHeightM, simulationTick, animalFocus);
    const pigeonHalfHeightM = view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT,
      pigeonDetail = !deepSurfacePaused && ready && layers.nature && layers.structures && projectionTransition <= 0.001 && pigeonHalfHeightM < PIGEON_DETAIL_LIMIT_M;
    const pigeonFocus = pigeonHalfHeightM < PIGEON_DETAIL_LIMIT_M ? animalFocus : undefined;
    if ((pigeonDetail || pigeonFocus) && !pigeonSceneRequested) {
      pigeonSceneRequested = true;
      void import("./pigeon-scene.ts").then(({ createPigeonScene }) => {
        pigeonScene = createPigeonScene(app, flatRoot, renderFrame);
      }).catch(error => console.warn("Settlement pigeons could not be displayed", error));
    }
    pigeonScene?.update(pigeonDetail, animalView.x, animalView.z, pigeonHalfHeightM, simulationTick, pigeonFocus,bird=>actualGaze("bird",bird.code,bird.position,bird.bearing));
    const frogHalfHeightM = view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT,
      frogDetail = !deepSurfacePaused && ready && layers.nature && projectionTransition <= 0.001 && frogHalfHeightM < FROG_DETAIL_LIMIT_M;
    const frogFocus = frogHalfHeightM < FROG_DETAIL_LIMIT_M ? animalFocus : undefined;
    if ((frogDetail || frogFocus) && !frogSceneRequested) {
      frogSceneRequested = true;
      void import("./wild-frog-scene.ts").then(({ createWildFrogScene }) => {
        frogScene = createWildFrogScene(app, flatRoot, renderFrame);
      }).catch(error => console.warn("Wild frogs could not be displayed", error));
    }
    frogScene?.update(frogDetail, animalView.x, animalView.z, frogHalfHeightM, simulationTick, frogFocus);
    const npcListOpen = npcListIsOpen();
    const residentInspectorOpen = residentInspectorIsOpen();
    if (!npcListOpen) nearestResidentPending = false;
    const heroScale = isHeroScale(view.halfHeight);
    if (focusPreviewReady&&!deepSurfacePaused) {
      const close = !document.hidden && ready && heroScale && projectionTransition <= .001,
        snapshot = close ? residentQueries.latest : undefined,
        revision = snapshot ? `${snapshot.id}/${snapshot.residents.length}` : "",
        refreshCandidates = close &&
          (realSecond !== focusLastCandidateSecond || revision !== focusLastCandidateSnapshot),
        candidateCodes = refreshCandidates ? snapshot?.residents.map(resident => resident.code) : undefined;
      if (refreshCandidates) {
        focusLastCandidateSecond = realSecond;
        focusLastCandidateSnapshot = revision;
      }
      simulation.stepResidentFocus(Math.max(simulation.tick, simulationTick), close
        ? inspection ? inspectionFocus : { ...view, ...movementFocusBuffer } : undefined, candidateCodes);
      const carried = simulation.residentFocusWalkCount > 0;
      if (writeFocusSave && ((hadCarriedFocus && !carried) ||
          (carried && !document.hidden && now >= nextFocusSaveMs))) writeFocusSave();
    }
    if (wasDeep!==deepSurfacePaused || realSecond !== lastSimulationRealSecond || lastResidentDetailVisible !== smallDetailsVisible ||
        heroScale !== lastHeroScale || npcListOpen !== lastNpcListOpen || residentInspectorOpen !== lastResidentInspectorOpen || selectionDirty) {
      // A camera-only focus/zoom changes the authoritative resident query key.
      // Dispatch its new view even when Fantasy Time is fixed (e.g. on-demand
      // evidence/replay). Otherwise "settled" can remain false indefinitely
      // with an idle resident worker and the previous view's snapshot.
      lastResidentDetailVisible = smallDetailsVisible;
      lastHeroScale = heroScale;
      lastNpcListOpen = npcListOpen;
      lastResidentInspectorOpen = residentInspectorOpen;
      if (view.halfHeight < 900){
        const residentPoint=inspection?inspectionViewPoint(inspection.frame,inspection.pose):view;
        simulation.setFocus(nearestPlace(residentPoint.x,residentPoint.z));
      }
      simulation.advance(Math.max(simulation.tick, simulationTick));
      lastSimulationRealSecond = realSecond;
      if (inspectedResidence?.ownerId && buildingPopupCode() === inspectedResidence.code) {
        const owner = simulation.projectedResidentByCode(inspectedResidence.ownerId);
        updateBuildingPopupOccupants(houseOccupants(inspectedResidence, owner));
      }
      // Both clocks describe the tick actually in force: authoritative Simulation
      // time, which every resident and schedule is evaluated at. During a pinned
      // evidence capture that is the pinned tick, so the realm and local labels
      // can never disagree about what the scene is showing.
      // The header shows local time only (updated in applyDaylight); simulation.tick stays global.
      setText($("simulation-status"),
        `${simulation.stats.residents} residents live in the focused country; ${simulation.stats.coarseCountries} countries tracked as summaries.`);
      // Logical inspection remains available before optional meshes and billboards
      // finish. Actor allocation keeps the original strict close-detail budget.
      const residentMode = residentViewQuery(view.halfHeight, residentInspectorOpen, ready);
      // Compute the canonical future close-view actor snapshot before terrain
      // completes. The existing residentMode.actors gate still prevents sprites
      // and selection from appearing before coherent world geometry.
      const queryActors = !deepSurfacePaused && (residentMode.actors || (!ready && heroScale));
      const query = (!deepSurfacePaused&&residentMode.inspect) || queryActors
        ? residentRequestForView(simulation.tick, residentQueryLimitForView(queryActors), queryActors) : undefined;
      // Read the previous authoritative result before switching camera keys;
      // ResidentQueryQueue.current intentionally hides a nonmatching key.
      const previousSnapshot = residentQueries.latest;
      if (query) {
        offerResidentQuery(query);
      } else {
        residentPhaseTimings.clearPending();
        residentQueries.clear();simulation.clearLocalResidentAuthority();
      }
      const retainedSnapshot = currentResidentSnapshot(residentQueries.current, previousSnapshot, query?.placeCode, simulation.tick, TIME_SCALE * 2, query);
      // Broad overlap permits real retained residents to keep rendering, but
      // cannot certify the newly requested close-up priority footprint.
      const recentSnapshot = retainedSnapshot && query?.viewport && retainedSnapshot.key !== query.key
        ? { ...retainedSnapshot, partial: true } : retainedSnapshot;
      // A camera shift of more than one quarter of the query radius does
      // not make still-visible, previously verified stationary people vanish.
      // Reuse only actual overlapping locations, same local day/routine and
      // still-legal grounded outdoor residents while fresh worker facts arrive.
      // This is incomplete presentation, never a new authoritative query.
      const original = previousSnapshot;
      const stationaryResidents = !recentSnapshot && original && query
        ? stationaryForView(original, query) : [];
      const snapshot = recentSnapshot ?? (original && stationaryResidents.length
        ? { ...original, residents: stationaryResidents, tick: simulation.tick, partial: true }
        : undefined);
      // A resident's accepted journey belongs to main Simulation Fantasy Time,
      // NOT the last routine-worker query timestamp. A slow worker may return a
      // snapshot from earlier in the walk: project the same original actor at
      // current authoritative tick instead of drawing stale road/door positions.
      // Ordinary routine residents keep their unchanged worker-owned snapshot,
      // unless the snapshot has fallen so far behind that it no longer describes
      // the same part of the day: a worker's normal lag is seconds, while a time
      // jump can leave it past a shift boundary and keep a guard visibly on duty
      // hours after its watch ended. Then the same identities are re-derived at
      // the current tick, because routines are analytical from absolute time.
      const acceptedSiteVisits = simulation.acceptedSiteVisitCount > 0;
      const displayTick = acceptedSiteVisits ? simulation.tick
        : residentSnapshotDisplayTick(snapshot?.tick ?? simulation.tick, simulation.tick);
      const projectedResidents = !deepSurfacePaused&&snapshot
        ? simulation.projectResidentView(snapshot.residents, displayTick, snapshot)
        : residentFocusPreview && query ? simulation.projectResidentView([], simulation.tick, query) : [];
      if (npcListOpen) {
        const nearby = recentSnapshot ? projectedResidents : [];
        const loading = !!query && (!recentSnapshot || !!recentSnapshot.partial);
        updateNpcList(nearby, loading, !!query);
        if (nearestResidentPending && !loading) {
          nearestResidentPending = false;
          const lonScale = Math.cos(flatToLonLat(view.x, view.z).lat);
          let nearest: Resident | undefined, distance = Infinity;
          for (const resident of nearby) {
            const candidate = Math.hypot(wrapSourceX(resident.x - view.x) * lonScale, resident.z - view.z);
            if (candidate < distance) { nearest = resident; distance = candidate; }
          }
          if (nearest) inspectResidentByCode(nearest.code);
        }
      }
      const inspectedCode = npcPopupCode();
      const existingSelected = inspectedCode
        ? actors.find(actor => actor.enabled && actorResidents.get(actor)?.code === inspectedCode)
        : undefined;
      // An in-flight view query must not erase a still-grounded selected 3D actor
      // simply because its old finite result is no longer the desired key.
      // Never retain stale time/remote scenery; no actor is invented.
      const snapshotRevision = snapshot
        ? `${snapshot.id}/${snapshot.residents.length}/${snapshot.partial ? "partial" : "complete"}/${displayTick !== snapshot.tick ? displayTick : ""}` : "";
      const selectedFromSnapshot = inspectedCode && snapshot
        ? projectedResidents.find(resident => resident.code === inspectedCode) : undefined;
      // The inspected resident is resolved from Simulation EVERY frame, never
      // from the object remembered by a pooled actor. An open card and its actor
      // must describe THIS Fantasy Time: a remembered object carries no tick, so
      // a day-shift guard could keep claiming "Guard duty 06:00–18:00, 80%" long
      // after going home to sleep, and a stale outdoor actor stayed on screen.
      // Bounded to one resident — the same per-frame authority already spent on
      // the real gate watch below.
      const authoritativeSelected = inspectedCode
        ? simulation.projectedResidentByCode(inspectedCode) : undefined;
      const currentSelected = authoritativeSelected;
      const selected = inspectedResidentSource(authoritativeSelected, selectedFromSnapshot);
      const selectionNearby = residentMode.actors &&
        selectedResidentVisibleInView(selected, query);
      // A legally staffed gate is part of the living world, not a dependent
      // result of the potentially slow full-population worker or a shortcut.
      // Reconstruct only the genuine on-duty guards at SEED posts intersecting
      // the actual close camera, with the authoritative Simulation validator.
      const dutyGuards: Resident[] = [];
      if (residentMode.actors && query) {
        const place = inspection?nearestPlace(query.x,query.z):nearestPlace(view.x,view.z);
        if (place) for (const code of dutyGuardCodesNearView(place, simulation.tick,
            query.x, query.z, query.radius)) {
          const guard = simulation.projectedResidentByCode(code);
          if (guard?.activity === "guard" &&
              selectedResidentVisibleInView(guard, query)) dutyGuards.push(guard);
        }
      }
      const dutyGuardRevision = `${query?.key ?? ""}/${dutyGuards.map(guard => guard.code).join(",")}`;
      const holdSelected = !dutyGuards.length && !snapshot &&
        selectedResidentCurrentCarryover(
          existingSelected ? actorResidents.get(existingSelected)?.code : undefined,
          currentSelected, query);
      if (holdSelected && existingSelected && currentSelected) {
        // No stale 2-second snapshot and no camera-created actor. Every
        // handoff frame uses the current Simulation resident and final surface
        // at their actual legal feet, while unrelated old actors stay hidden.
        actorResidents.set(existingSelected, currentSelected);
        actorSources.set(existingSelected, { x: currentSelected.x, z: currentSelected.z });
        actorMotion.delete(existingSelected);
        positionActor(existingSelected, currentSelected.x, currentSelected.z);
        for (const actor of actors) if (actor !== existingSelected) {
          actor.enabled = false;
          actorResidents.delete(actor);
          actorMotion.delete(actor);
        }
      } else if (!residentMode.inspect || !residentMode.actors || !snapshot ||
          snapshotRevision !== lastResidentSnapshot || dutyGuardRevision !== lastDutyGuardRevision) {
        lastDutyGuardRevision = dutyGuardRevision;
        const residents = projectedResidents;
        if (snapshot) {
          // Do not consume the actor snapshot's presentation revision while
          // coherent terrain is still pending. When ready flips, the SAME
          // canonical early result must populate the visible actor pool.
          if (residentActorSnapshotMayMarkPresented(residentMode.actors, queryActors)) lastResidentSnapshot = snapshotRevision;
          actorSnapshotTick = simulation.tick;
          if (!snapshot.partial) simulation.acceptResidentQuery(residents, snapshot.query);
        }
        // A fresh snapshot may omit the clicked resident from its first eight.
        // Append only its actual current Simulation state when still in view.
        const visible = residentMode.actors
          ? residents.filter((resident) => resident.grounded && !resident.indoors &&
              (!inspection||selectedResidentVisibleInView(resident,query))) : [];
        if (residentMode.actors && query) {
          // The real active watch is independent of resident-worker latency.
          // Reuse the same canonical actor pool, with no fake guards or routes.
          for (const guard of dutyGuards)
            if (!visible.some(resident => resident.code === guard.code)) visible.push(guard);
          for (const code of focusedWatchCodes) {
            if (visible.some(resident => resident.code === code)) continue;
            const watch = simulation.projectedResidentByCode(code);
            if (watch?.activity === "guard" && selectedResidentVisibleInView(watch, query))
              visible.push(watch);
          }
        }
        // A camera-only worker handoff can have real on-duty guards even
        // when the full population snapshot is temporarily unavailable.
        // Keep the selected civilian as well, but ONLY from its current
        // Simulation projection; never reuse stale worker/camera positions.
        if ((snapshot || currentSelected) && selectionNearby && selected &&
            !visible.some(resident => resident.code === selected.code)) visible.push(selected);
        for (let i = 0; i < visible.length; i++) {
          if (!actors[i]) {
            const actor = characterVisuals.create();
            flatRoot.addChild(actor);
            actors.push(actor);
          }
          const height = characterHeightM(CHARACTER_TYPES[visible[i].character] || CHARACTER_TYPES.default, visible[i].appearance.silhouette);
          const scale = elevationToRenderY(height / DEFAULT_CHARACTER_HEIGHT_M);
          actors[i].setLocalScale(scale, scale, scale);
          characterVisuals.palette(actors[i], visible[i].variant);
          void characterVisuals.character(actors[i], visible[i].character, visible[i].code);
          characterVisuals.move(actors[i], 0, 0, 1);
          actors[i].enabled = true;
          actorSources.set(actors[i], { x: visible[i].x, z: visible[i].z });
          actorResidents.set(actors[i], visible[i]);
          // Walkers glide along the legal street path over the next real second (the simulation's walk window).
          const walk = visible[i].walkAhead;
          if (visible[i].activity === "commute" && walk && walk.length >= 2) {
            // The Simulation walk window is metrically paced. Flat equirectangular
            // source lengths overstate east-west travel at high latitude: keep
            // canonical physical segment lengths, with seam-safe display points.
            const { points, lengths, total } = residentWalkingPolyline(walk);
            // The accepted traveller's walkAhead starts at this main
            // Simulation tick. Routine worker routes still start at their
            // original snapshot tick; neither may gain extra path distance.
            const startTick = acceptedSiteVisits &&
              simulation.preparedSiteVisitFor(visible[i].code)
              ? simulation.tick : snapshot?.tick ?? simulation.tick;
            actorMotion.set(actors[i], { points, lengths, total, startTick });
          } else actorMotion.delete(actors[i]);
          positionActor(actors[i], visible[i].x, visible[i].z);
        }
        for (let i = visible.length; i < actors.length; i++) {
          actors[i].enabled = false;
          actorResidents.delete(actors[i]);
          actorMotion.delete(actors[i]);
        }
        setText($("simulation-status"),
          `${simulation.stats.logicalResidents.toLocaleString()} logical residents · ${visible.length} visible actors · ${actors.length} pooled actors · ${snapshot?.partial ? "discovering more outdoor residents" : `${simulation.stats.query.evaluatedResidents.toLocaleString()} spatial candidates evaluated`}.`);
        // The pool now holds snapshot-derived placements; reconciliation must run
        // even if Fantasy Time is pinned and the tick cannot change.
        drawnPoolRevision++;
      }
    }
    // An open character card follows Fantasy Time even when no worker snapshot
    // changes. It is always built from Simulation's CURRENT projection, never
    // from a snapshot, a carry-over or an actor's remembered object, so a guard
    // who has gone home to sleep can never keep displaying a day watch. Rendered
    // once per Simulation tick, not once per animation frame.
    const openPopupCode = npcPopupCode();
    if (openPopupCode &&
        (openPopupCode !== lastRenderedPopup.code || simulation.tick !== lastRenderedPopup.tick)) {
      const resident = simulation.projectedResidentByCode(openPopupCode);
      if (resident) {
        showNpcPopup(resident, simulation.tick);
        lastRenderedPopup = { code: openPopupCode, tick: simulation.tick };
      }
    }
    // Re-validate the drawn pool against authoritative Simulation before any of it
    // is presented, so a stale worker snapshot can never leave somebody standing in
    // the street after they have gone indoors or walked away.
    if(!deepSurfacePaused)reconcileDrawnActors(actors, characterVisuals);
    // Per-frame walking: interpolate along the street route between Fantasy Time samples.
    if (!deepSurfacePaused&&actorMotion.size) {
      // Derive both position and animation from the SAME absolute Fantasy Time
      // as the original Simulation snapshot. A frozen clock cannot carry an
      // original SEED actor into an unvalidated future 3D position.
      for (const [actor, motion] of actorMotion) {
        if (!actor.enabled) continue;
        const { points, lengths } = motion,
          target = residentMotionFraction(simulationTick, motion.startTick, TIME_SCALE) * motion.total;
        let k = 1;
        while (k < lengths.length - 1 && lengths[k] < target) k++;
        const a = points[k - 1], b = points[k], span = lengths[k] - lengths[k - 1],
          f = span > 0 ? Math.min(1, (target - lengths[k - 1]) / span) : 1,
          x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
        actorSources.set(actor, { x, z });
        positionActor(actor, x, z);
        // The optional 3D character faces the same physical local bearing
        // used for canonical travel, not a distorted map-space diagonal.
        const direction = residentWalkingHeadingDelta(a, b);
        characterVisuals.move(actor, .8, direction.east, direction.south);
      }
    }
    // Presentation-only crowd separation: two people can legitimately share a
    // doorway or handover spot, but the cut-outs must never draw as one figure.
    // Only the drawn position is nudged; Simulation coordinates are untouched.
    const visibleActors = deepSurfacePaused?[]:[...actorSources].filter(([actor]) => actor.enabled && actorResidents.has(actor));
    // Actual exterior actors after native reconciliation and walking, before the
    // presentation-only crowd separation. This bounded roster is used on the
    // next frame, and never comes from a camera ray or screen visibility.
    if(attentionSession!==attentionRosterOwner||attentionNow-attentionRosterAt>=200){
      attentionRosterAt=attentionNow;attentionRosterOwner=attentionSession;
      const targets:SceneAttentionTarget[]=[];
      if(attentionSession&&proximity){
        const player=proximity.player,playerId=getProtagonistCode()??"fps-player";
        targets.push({id:playerId,kind:"player",position:player});
        const nearby=visibleActors.flatMap(([actor,source])=>{
          const resident=actorResidents.get(actor);
          if(!resident||!resident.grounded||resident.indoors||resident.code===playerId)return [];
          const position={...sourceToLonLat(source.x,source.z),elevation:actor.getPosition().y*CANONICAL_METRES_PER_SOURCE_UNIT};
          const distance=greatCircleDistance(player,position);
          return distance<=40?[{id:resident.code,kind:"npc" as const,position,distance}]:[];
        }).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id)).slice(0,31);
        targets.push(...nearby);
      }
      animalSceneAttention.update(attentionSession,attentionNow,targets,attentionSession?(from,to,eyeM)=>{
        if(inspection!==attentionSession)return false;
        const local=(p:CanonicalPosition,height:number)=>{
          const s=lonLatToSource(p.lon,p.lat),v=attentionSession.frame.sourceToRender(s.x,s.z);
          return {x:v.x*CANONICAL_METRES_PER_SOURCE_UNIT,z:v.z*CANONICAL_METRES_PER_SOURCE_UNIT,y:p.elevation+height};
        };
        return attentionSession.native.clear(local(from,eyeM),local(to,1.2),{radiusM:.035,heightM:.08})===true;
      }:undefined);
    }
    if (visibleActors.length > 1) {
      const separated = separateVisibleActors(visibleActors.map(([actor, source]) => ({
        code: actorResidents.get(actor)!.code, x: source.x, z: source.z,
      })));
      for (const [actor] of visibleActors) {
        const point = separated.get(actorResidents.get(actor)!.code);
        if (point) positionActor(actor, point.x, point.z);
      }
    }
    // Face from the final drawn transform. FPS uses the camera's heading so a
    // close pass cannot swing an upright illustration edge-on.
    if(!deepSurfacePaused)for (const actor of actors) if (actor.enabled) characterVisuals.face(actor, camera, !!inspection);
    // Full candidate/depth scans remain throttled. Once paired, refresh only
    // the two actual drawn actors every frame: identity, feet, and screen head.
    const chatterNow = performance.now();
    chatterPlayer=gameplayCanUse()&&proximity&&!vrInspection?.busy&&!touchInspectionBlocked()&&
      (inspection?.touch||inspectionLock?.phase==="immersive")?projectChatterListener(renderFrame,proximity.player):undefined;
    syncApproachReaction(chatterNow,visibleActors);
    if (projectionTransition <= 0.001 && camera.camera && visibleActors.length > 1) {
      chatterScanDue=chatterNow-lastChatterScan>400;
      if(chatterScanDue){lastChatterScan=chatterNow;chatterOcclusion.clear();chatterBodyOcclusion.clear();chatterPairMemo=undefined;}
      const activeCodes=chatter.activeCodes;
      const scan=activeCodes.length?visibleActors.filter(([actor])=>activeCodes.includes(actorResidents.get(actor)?.code??"")):
        chatterScanDue?visibleActors:[];
      const chatterSpeakers:ChatterActor[]=[];
      const lens=camera.camera,rect=scan.length?canvas.getBoundingClientRect():undefined,m=CANONICAL_METRES_PER_SOURCE_UNIT;
      for(const [actor,source] of scan){
        if(!rect)break;
        const resident=actorResidents.get(actor);
        if(!resident||!resident.grounded||resident.indoors||!actor.enabled||!residentInFrontOfCamera(actor))continue;
        characterVisuals.headPoint(actor,chatterHead);
        lens.worldToScreen(chatterHead,chatterScreen);
        const headX=chatterScreen.x,headY=chatterScreen.y,screenX=headX+rect.left,screenY=headY+rect.top;
        if(screenX<12||screenX>innerWidth-12||screenY<100||screenY>innerHeight-110)continue;
        const pos=actor.getPosition(),x=pos.x*m,y=pos.y*m,z=pos.z*m,depth=lens.viewMatrix.transformPoint(chatterHead,chatterScreen).z;
        chatterSpeakers.push({
          code:resident.code,name:resident.name,role:String(resident.role),x,y,z,screenX,screenY,
          encounterParticipant:()=>{
            const current=simulation.projectedResidentByCode(resident.code,simulation.tick);
            return current&&actor.enabled&&actorResidents.get(actor)?.code===current.code&&current.grounded&&!current.indoors?peerDialogueParticipant(current,peerFacts(current)):undefined;
          },
          context:()=>{
            const place=places.find(entry=>(entry.kind==="city"||entry.kind==="village")&&
              Math.hypot(wrapSourceX(entry.x-source.x),entry.z-source.z)<(entry.kind==="city"?metresToSource(760):metresToSource(300)));
            return {scene:place?{id:place.id,settlement:place.name,region:countryOf(place),kind:place.kind==="city"?"city":"village"}:undefined,
              second:localSecondOfDay(simulationTick,flatToLonLat(source.x,source.z).lon),travelling:resident.travelProgress!==undefined,
              activity:resident.activity,mood:resident.mood.value,sociability:resident.traits.personality.sociability};
          },
          visible:()=>{
            // Cheap current admission and screen hit are never cached.
            if(!actor.enabled||actorResidents.get(actor)?.code!==resident.code||!actorSources.has(actor)||!hasResidentMesh(actor)||
              document.elementFromPoint(screenX,screenY)!==canvas)return false;
            const known=chatterOcclusion.get(actor),eye=camera.getPosition();
            if(known&&known.code===resident.code){
              // Significant movement invalidates stale depth before the next
              // bounded scan. Cancel instead of showing an orphan reply.
              return known.visible&&Math.hypot(x-known.x,y-known.y,z-known.z)<=.35&&
                Math.hypot(screenX-known.screenX,screenY-known.screenY)<=12&&eye.distance(known.camera)*m<=.35;
            }
            if(!chatterScanDue)return false;
            const visible=!solidWorldBlocksTap(headX,headY,depth,lens,true);
            chatterOcclusion.set(actor,{code:resident.code,x,y,z,screenX,screenY,camera:eye.clone(),visible});return visible;
          },
        });
      }
      if(chatterPlayer&&chatterSpeakers.some(speaker=>chatterListenerNear(speaker,chatterPlayer)))ensureEncounterCatalog();
      chatter.update(chatterNow,simulationTick,chatterSpeakers);
    } else {
      chatterOcclusion.clear();chatterBodyOcclusion.clear();chatterPairMemo=undefined;
      chatter.update(chatterNow,simulationTick,[]);
    }
    npcVoice.update(chatter.speechLine,gameplayCanUse()&&!!chatterPlayer&&!directDialog?.open&&!vrInspection?.busy&&!deepSurfacePaused&&projectionTransition<=.001);
    // Keep one screen-space marker attached to the actual enabled 3D-world actor.
    // A popup with no rendered, onscreen resident gets no invented world anchor.
    const inspectedCode = npcPopupCode();
    const pinnedDoor = ownedDoorPinAtFocus(focusedOwnedDoorPin, view.x, view.z,
      inspectedCode, view.yaw, bridgeInspectionAngle);
    if (focusedOwnedDoorPin && !pinnedDoor) focusedOwnedDoorPin = undefined;
    // A cached door belongs only to its original selected SEED resident.
    // Switching inspectors while the new actor is offscreen must never expose
    // the previous person's entrance as this person's authoritative home.
    if (inspectedCode !== markedResidentCode) {
      selectedDoorPoint = undefined;
      selectedHomeDoorMarker.dataset.homeEntrance = "";
      selectedHomeDoorMarker.hidden = true;
    }
    const inspectedActor = inspectedCode && projectionTransition <= 0.001
      ? actors.find(actor => actor.enabled && actorResidents.get(actor)?.code === inspectedCode &&
          hasResidentMesh(actor) && residentInFrontOfCamera(actor))
      : undefined;
    if (inspectedActor) {
      const foot = inspectedActor.getPosition();
      // Ground indicator uses the rendered actor root, never an invented scheduled location.
      // The rendered actor origin is physical feet. A source/render-unit offset here
      // used to lift the selected-foot marker by ~30 cm, not the intended 2 cm.
      // Keep UI anchoring in canonical metres like the depth-tested ring itself.
      selectedResidentGround.set(foot.x, foot.y + elevationToRenderY(0.02), foot.z);
      camera.camera!.worldToScreen(selectedResidentGround, selectedResidentGroundScreen);
      const gx = Math.round(selectedResidentGroundScreen.x), gy = Math.round(selectedResidentGroundScreen.y);
      // This painted ring uses the same Simulation actor transform and scene
      // depth as the world. Roofs and walls occlude it naturally on both GPUs.
      selectedFootRing.enabled = gx >= 16 && gx <= innerWidth - 16 &&
        gy >= 90 && gy <= innerHeight - 120;
      if (selectedFootRing.enabled) selectedFootRing.setLocalPosition(inspectedActor.getLocalPosition());
      // Attach the selected caption to the actual transformed illustration.
      // Its painted head may extend toward the camera and above the body.
      characterVisuals.headPoint(inspectedActor, selectedResidentWorld);
      selectedResidentWorld.y += .04;
      camera.camera!.worldToScreen(selectedResidentWorld, selectedResidentScreen);
      const x = Math.round(selectedResidentScreen.x), y = Math.round(selectedResidentScreen.y);
      if (x >= 80 && x <= innerWidth - 80 && y >= 110 && y <= innerHeight - 120) {
        if (markedResidentCode !== inspectedCode) {
          markedResidentCode = inspectedCode;
          const resident = actorResidents.get(inspectedActor)!;
          selectedResidentName.textContent = `Selected · ${resident.name}`;
          selectedResidentMarker.dataset.residentCode = inspectedCode;
          const place = places.find(place => place.id === resident.settlement);
          const door = place ? resolvedSettlementHomeDoorFor(place, resident.index) : null;
          selectedDoorPoint = door
            ? { x: door.x, z: door.z, y: finalSurfaceAt(door.x, door.z).surfaceHeight + 0.12 }
            : undefined;
          selectedHomeDoorMarker.dataset.homeEntrance = door ? resident.homeEntrance : "";
        }
        // Displace the name to reveal the actual small on-scene character.
        const right = residentLabelRightOfActor(x, innerWidth, innerHeight);
        // The caption sits beside the selected actor; its marker dot must
        // face the actor, not point at a different person behind the label.
        const anchorSide = right ? "left" : "right";
        if (selectedResidentMarker.dataset.anchorSide !== anchorSide)
          selectedResidentMarker.dataset.anchorSide = anchorSide;
        const transform = `translate3d(${x + (right ? 14 : -14)}px, ${y}px, 0) translate(${right ? "0" : "-100%"}, -110%)`;
        if (transform !== markedResidentTransform) {
          selectedResidentMarker.style.transform = transform;
          markedResidentTransform = transform;
        }
        selectedResidentMarker.hidden = false;
      } else selectedResidentMarker.hidden = true;
    } else {
      selectedResidentMarker.hidden = true;
      selectedFootRing.enabled = false;
      if (inspectedCode !== markedResidentCode) selectedDoorPoint = undefined;
    }
    // The already-resolved SEED doorway stays visible after camera-only home
    // focus even when the selected character leaves the actor render query.
    const markedDoor = inspectedCode ? selectedDoorPoint : pinnedDoor;
    if (markedDoor && projectionTransition <= 0.001) {
      if (pinnedDoor) selectedHomeDoorMarker.dataset.homeEntrance = pinnedDoor.homeEntrance;
      const door = renderFrame.sourceToRender(markedDoor.x, markedDoor.z, markedDoor.y);
      selectedHomeDoorWorld.set(door.x, door.y, door.z);
      camera.camera!.worldToScreen(selectedHomeDoorWorld, selectedHomeDoorScreen);
      const dx = Math.round(selectedHomeDoorScreen.x), dy = Math.round(selectedHomeDoorScreen.y),
        visibleDoor = dx >= 90 && dx <= innerWidth - 90 &&
          dy >= 100 && dy <= innerHeight - 120 &&
          (selectedResidentMarker.hidden ||
            // A label anchored at the same SEED door as the selected person's
            // feet must not cover their real 2D body (head distance was wrong).
            ownedDoorLabelClearOfResident(
              { x: dx, y: dy }, selectedResidentGroundScreen, selectedResidentScreen));
      if (visibleDoor) {
        const transform = `translate3d(${dx}px, ${dy}px, 0) translate(-50%, -190%)`;
        if (transform !== markedDoorTransform) {
          selectedHomeDoorMarker.style.transform = transform;
          markedDoorTransform = transform;
        }
        selectedHomeDoorMarker.hidden = false;
      } else selectedHomeDoorMarker.hidden = true;
    } else selectedHomeDoorMarker.hidden = true;
    if (!inspectedCode) {
      markedResidentCode = "";
      selectedDoorPoint = undefined;
      if (!pinnedDoor) selectedHomeDoorMarker.dataset.homeEntrance = "";
    }
    if (dt > 1 / 30) slowFrameCount++;
    droppedFrameCount += Math.max(0, Math.floor(dt / (1 / 60)) - 1);
    applyDaylight(simulation.tick,dt);
    updateHandoff(dt);
    if(inspection&&!deepSurfacePaused){
      const p=inspectionViewPoint(inspection.frame,inspection.pose),focus=flatToLonLat(p.x,p.z);
      nightStars.update(camera,projectionTransition<=.001,localSecondOfDay(simulation.tick,focus.lon),focus.lat,displayedDaylight?.daylight??1,flatBackdrop,sun.up,fpsCaster);
    }else nightStars.update(camera,false,0,0,1,flatBackdrop);
    const twinkle=starTwinkleUniform(simulationTick,TIME_SCALE,reducedStarMotion.matches);
    globe?.setStarTwinkle(twinkle);
    nightStars.setTwinkle(twinkle);
    sunGlare.update(Boolean(!deepSurfacePaused&&inspection&&projectionTransition<=.001&&coverageComplete&&!lodTransition),sun.up,fpsCaster);
    sun.light!.castShadows =
      !deepSurfacePaused && view.halfHeight < 500 && projectionTransition <= 0.001 && (!inspection || fpsCaster.strength>.001);
    const destinations =
      projectionTransition > 0.001 || view.halfHeight > 25000
        ? continents.map((c) => ({
            ...c,
            id: `continent-${c.id}`,
            kind: "continent",
          }))
        : view.halfHeight > 1000
          ? countries.map((c) => ({ ...c, id: c.code, kind: "country" }))
          : view.halfHeight > 230
            ? cities
            : villages;
    const visibleLabels = new Set<string>();
    const anchors: {
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }[] = [];
    const focusRender = renderFrame.sourceToRender(view.x, view.z);
    for (const place of destinations) {
      let screen: pc.Vec3;
      const placeHeight = Math.max(0, heightAt(place.x, place.z)) + 2,
        localPoint = renderFrame.sourceToRender(place.x, place.z, placeHeight);
      if (projectionTransition > 0.001) {
        const focusY = elevationToRenderY(localVisibleSurfaceHeight(view.x, view.z));
        flatLabelPoint.set(
          localPoint.x - focusRender.x,
          PLANET_RADIUS + localPoint.y - focusY,
          localPoint.z - focusRender.z,
        );
        const flatScreen = camera.camera!.worldToScreen(flatLabelPoint);
        const { lon, lat } = flatToLonLat(place.x, place.z),
          onFront = globe!.worldPoint(lon, lat, globePoint);
        if (
          (!onFront || globe!.frontness(globePoint) < 0.08) &&
          projectionTransition > 0.55
        )
          continue;
        if (onFront) {
          const globeScreen = camera.camera!.worldToScreen(globePoint),
            t = projectionTransition;
          screen = new pc.Vec3(
            flatScreen.x + (globeScreen.x - flatScreen.x) * t,
            flatScreen.y + (globeScreen.y - flatScreen.y) * t,
            flatScreen.z + (globeScreen.z - flatScreen.z) * t,
          );
        } else screen = flatScreen;
      } else {
        if (
          Math.abs(localPoint.x - focusRender.x) >
            view.halfHeight * view.aspect * 1.4 ||
          Math.abs(localPoint.z - focusRender.z) > view.halfHeight * 1.5
        )
          continue;
        screen = camera.camera!.worldToScreen(
          new pc.Vec3(localPoint.x, localPoint.y, localPoint.z),
        );
      }
      if (
        screen.x < 15 ||
        screen.x > innerWidth - 15 ||
        screen.y < 90 ||
        screen.y > innerHeight - 120
      )
        continue;
      const id = String(place.id);
      visibleLabels.add(id);
      let label = labelNodes.get(id);
      if (!label) {
        label = document.createElement("div");
        label.className = `map-label ${place.kind}`;
        label.textContent = place.name;
        // Town and village labels are buttons: click to centre on the settlement and open its card.
        if (place.kind === "city" || place.kind === "village") {
          label.classList.add("clickable");
          label.title = `About ${place.name}`;
          label.addEventListener("click", (event) => { event.stopPropagation(); openSettlementCard(place as (typeof places)[number]); });
        }
        labels.append(label);
        labelNodes.set(id, label);
        labelResizeObserver.observe(label);
      }
      anchors.push({
        id,
        x: screen.x,
        y: screen.y,
        width: 0,
        height: 0,
      });
    }
    for (const [id, label] of labelNodes)
      if (!visibleLabels.has(id)) {
        labelResizeObserver.unobserve(label);
        label.remove();
        labelNodes.delete(id);
        labelDimensions.delete(id);
      }
    // Compute the cheap canonical anchor key before any potentially synchronous
    // DOM measurement. Stable camera/layout frames perform zero label/panel reads.
    const anchorKey = labelAnchorFingerprint(innerWidth, innerHeight, anchors);
    if (labelLayoutNeedsMeasurement(anchorKey, labelAnchorKey, labelMeasurementsDirty)) {
      labelAnchorKey = anchorKey;
      if (labelMeasurementsDirty) {
        labelDimensions.clear();
        measuredObstacles = [
          "masthead", "region-panel", "cell-panel", "travel-panel",
          "bottom-bar", "map-controls", "telemetry",
          "focus-coordinates", "centre-marker",
        ]
          .flatMap((name) =>
            Array.from(document.querySelectorAll(`#${name},.${name}`)),
          )
          .map((node) => node.getBoundingClientRect())
          .filter((r) => r.width && r.height)
          .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
      }
      labelMeasurementsDirty = false;
      for (const anchor of anchors) {
        let size = labelDimensions.get(anchor.id);
        if (!size) {
          const label = labelNodes.get(anchor.id)!;
          size = { width: label.offsetWidth, height: label.offsetHeight };
          labelDimensions.set(anchor.id, size);
        }
        anchor.width = size.width;
        anchor.height = size.height;
      }
      const obstacles = measuredObstacles;
      const fingerprint = JSON.stringify([
        innerWidth, innerHeight,
        anchors.map((a) => [a.id, Math.round(a.x), Math.round(a.y), a.width, a.height]),
        obstacles,
      ]);
    if (fingerprint !== labelFingerprint) {
      labelFingerprint = fingerprint;
      const placed = placeLabels(anchors, innerWidth, innerHeight, obstacles);
      labelState = placed.map((p) => ({
        id: p.id,
        anchor: { x: p.x, y: p.y },
        rect: p.rect,
        leader: p.leader,
      }));
      const leaders = $("label-leaders");
      leaders.replaceChildren();
      for (const p of placed) {
        labelNodes.get(p.id)!.style.transform =
          `translate(${p.rect.x}px,${p.rect.y}px)`;
        if (p.leader) {
          const line = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "line",
          );
          for (const [key, value] of Object.entries({
            x1: p.x,
            y1: p.y,
            x2: p.endX,
            y2: p.endY,
          }))
            line.setAttribute(key, String(value));
          leaders.append(line);
        }
      }
    }
    }
    const speed = innerHeight * Math.min(dt, 0.05) * 0.2;
    const dx =
      (pressed.has("d") || pressed.has("ArrowRight") ? 1 : 0) -
      (pressed.has("a") || pressed.has("ArrowLeft") ? 1 : 0);
    const dz =
      (pressed.has("s") || pressed.has("ArrowDown") ? 1 : 0) -
      (pressed.has("w") || pressed.has("ArrowUp") ? 1 : 0);
    if (gameplayCanUse()&&!inspection&&(dx || dz))
      panScreen(
        innerWidth / 2,
        innerHeight / 2,
        innerWidth / 2 - dx * speed,
        innerHeight / 2 - dz * speed,
      );
    if (gameplayCanUse()&&!inspection&&(pressed.has("q") || pressed.has("e"))) {
      view.yaw += (pressed.has("e") ? 1 : -1) * dt * 0.7;
      updateCamera();
    }
    updateNavigationHud();
    // Selected travel route: projected from canonical points, blended like the labels.
    const projectOverlay: RouteProjector = (point) => {
      point.height ??= localVisibleSurfaceHeight(point.x, point.z) + 3;
      const local = renderFrame.sourceToRender(point.x, point.z, point.height);
      if (projectionTransition <= 0.001) {
        const screen = camera.camera!.worldToScreen(new pc.Vec3(local.x, local.y, local.z));
        return { x: screen.x, y: screen.y };
      }
      // Handoff/globe: same flat-to-globe blend the place labels use.
      const focusRender = renderFrame.sourceToRender(view.x, view.z),
        focusY = elevationToRenderY(localVisibleSurfaceHeight(view.x, view.z));
      flatLabelPoint.set(
        local.x - focusRender.x,
        PLANET_RADIUS + local.y - focusY,
        local.z - focusRender.z,
      );
      const flatScreen = camera.camera!.worldToScreen(flatLabelPoint),
        onFront = globe!.worldPoint(point.lon, point.lat, globePoint);
      if ((!onFront || globe!.frontness(globePoint) < 0.08) && projectionTransition > 0.55)
        return undefined;
      if (!onFront) return { x: flatScreen.x, y: flatScreen.y };
      const globeScreen = camera.camera!.worldToScreen(globePoint),
        t = projectionTransition;
      return {
        x: flatScreen.x + (globeScreen.x - flatScreen.x) * t,
        y: flatScreen.y + (globeScreen.y - flatScreen.y) * t,
      };
    };
    updateRouteOverlay(projectOverlay);
    updateContinuityOverlay(projectOverlay, flatToLonLat(view.x, view.z), { pending: inFlight, prepared: uploads.length, active: activeKeys.length, cached: tileCache.size });
    if (!errorText) {
      uploadsThisFrame=0;const uploadStarted=performance.now();
      // After the entrance hall, resident interior data gets first use of
      // the common upload budget. Existing surface queues keep their order.
      if(deepSurfacePaused)syncCaveDoor();
      // At a grounded entrance the ready room needs the same one-upload
      // slot as background terrain. Offer it first, never a second slot.
      // syncResidenceDraw still enforces every owner/plan/ground/memory gate.
      const cavePriority=Boolean(deepSurfacePaused||caveDraw?.open||pendingCaveDoor);
      const earlyResidence=offerReadyResidenceDrawFirst(
        Boolean(inspection?.pose.grounded),Boolean(residenceDraw),Boolean(lastResidencePrewarm),cavePriority);
      const earlyDoor=offerPendingResidenceDoorFirst(
        Boolean(inspection?.pose.grounded),Boolean(residenceDraw),
        Boolean(pendingResidenceDoor&&pendingResidenceDoor.frame===inspection?.frame),cavePriority);
      if(earlyResidence)syncResidenceDraw();
      // Road clipping and leaf activation each use their own later frame,
      // still inside the same one-upload cap and the normal reach checks.
      if(earlyDoor)syncResidenceDoorAction();
      // The native terrain and local contact ring must already be present.
      // When nearby dressing was deferred, give it an occasional *existing*
      // slot before background uploads, never before structural/cave work.
      const themedFrame=++themedPriorityFrame,groundedThemed=Boolean(inspection?.pose.grounded),
        deferredThemed=Boolean(themedScene?.hasDeferredUploads()),themedStructuralPriority=cavePriority||earlyResidence||earlyDoor||Boolean(pendingResidenceDoor),
        themedSlotAvailable=uploadsThisFrame<streamingBudget.maxUploadsPerFrame;
      const themedCoherent=themedFrame%3===0&&groundedThemed&&deferredThemed&&!themedStructuralPriority&&themedSlotAvailable&&
        coverageComplete&&!lodTransition&&inspectionFocusKeys.length>0&&inspectionFocusKeys.every(k=>{
          const t=tileCache.get(k);return t?.entity.enabled&&inspectionDetail?.get(k,t.serial);
        });
      const themedFirst=offerDeferredThemedUploadFirst(themedFrame,groundedThemed,themedCoherent,deferredThemed,
        themedStructuralPriority,themedSlotAvailable);
      if(themedFirst)updateThemedWorld();
      processStreaming(material,uploadStarted);updateFpsForest(material);
      if(!deepSurfacePaused)updateFpsForestPromotions(performance.now());
      for (const key of new Set([...activeKeys,...(lodTransition?.oldKeys??[])])){
        const record=tileCache.get(key);
        if(record?.entity.enabled) syncFpsForestOwner(record);
      }
      probeResidencePrewarm();
      if(!earlyResidence&&(inspection||residenceDraw))syncResidenceDraw();
      if(!deepSurfacePaused)syncCaveDoor();
      syncSunkenSkirtPresentation();
      if(!earlyDoor)syncResidenceDoorAction();
      syncDirectResidentPrompt?.();
      if(vrInspection?.active)vrInspection.syncHud(residenceDoorAction);
      if(!deepSurfacePaused)refreshBuildingGlow(simulation.tick,uploadStarted);
    }
    updateThemedWorld();
    updatePublicSigns();
    syncHomeResident();
    if(localRoadMarker&&!globeShown&&projectionTransition<=.001&&
       greatCircleDistance(sourceToLonLat(view.x,view.z),localRoadMarker.centre)<150){
      const {a,b}=localRoadMarker;
      app.drawLine(flatWorldPoint(a.x,a.z,a.y),flatWorldPoint(b.x,b.z,b.y),new pc.Color(1,.18,.1),true);
    }
    if (layers.grid && !globeShown)
      for (const key of activeKeys) {
        const t = tileCache.get(key)!.tile;
        const corners = [
          [t.minX, t.minZ],
          [t.minX + t.size, t.minZ],
          [t.minX + t.size, t.minZ + t.size],
          [t.minX, t.minZ + t.size],
        ];
        for (let i = 0; i < 4; i++) {
          const a = corners[i],
            b = corners[(i + 1) % 4];
          app.drawLine(
            flatWorldPoint(a[0], a[1], localVisibleSurfaceHeight(a[0], a[1]) + 0.8),
            flatWorldPoint(b[0], b[1], localVisibleSurfaceHeight(b[0], b[1]) + 0.8),
            new pc.Color(0.91, 0.77, 0.42),
            true,
          );
        }
      }
    statsElapsed += dt;
    frames++;
    if (statsElapsed >= 1) {
      fps = Math.round(frames / statsElapsed);
      measuredStreamingFps = fps;
      statsElapsed = 0;
      frames = 0;
    }
    frameIntervalSamples.record(dt * 1000);
    cpuUpdateSamples.record(performance.now() - cpuUpdateStarted);
  });
  app.on("frameend", () => {
    // Read engine counters after rendering. Draw calls refer to the previous
    // completed frame; CPU frame excludes GPU execution/browser compositing.
    const stats = app.stats;
    engineCpuUpdateSamples.record(stats.cpuUpdateTime);
    cpuRenderSamples.record(stats.cpuRenderTime);
    drawCallSamples.record(stats.drawCallCount);
    // A ready world that submits nothing draws only the clear colour, which is the
    // reported "whole screen is flat dark green". Record it honestly instead of
    // leaving it invisible: the run of empty frames and the backend are enough to
    // tell a culled/enable fault from a backend that accepted nothing.
    if (ready && initialWorldComplete && stats.drawCallCount === 0) {
      blindFrameRun++;
      if (blindFrameRun === 30) {
        blindFrameReports++;
        lastBlindFrame = { at: Date.now(), backend: rendererState.backend, phase: rendererState.phase,
          tiles: activeKeys.length, pending: pending.size };
        console.warn(`[render] ${blindFrameRun} consecutive frames drew nothing ` +
          `(backend ${rendererState.backend}, ${activeKeys.length} active tiles, ${pending.size} pending)`);
      }
    } else if (blindFrameRun > 0) blindFrameRun = 0;
    if (cpuFrameStartedAt > 0) cpuFrameSamples.record(performance.now() - cpuFrameStartedAt);
    if (profileGpu) gpuFrameSamples.record(stats.gpuFrameTime);
  });
  // Only the genuine screenshot-tool session can briefly quiesce geometry
  // uploads and worker prefetch while continuing normal GPU frames, actor
  // animation, clock advancement, resident queries and Simulation validation.
  const capturePresentation = (window as Window & { __advisorCaptureMode?: boolean }).__advisorCaptureMode
    ? (() => {
        let captureRenderToken = 0, paintedToken = 0;
        return {
          // Acquire actual ready geometry and the optional-streaming hold in
          // the SAME JS turn, not across a browser screenshot round-trip.
          quiesceStreaming(freezeAfterFrame = false) {
            const state = (window as Window & {
              advisorWorld?: { state: { ready: boolean; settled: boolean; pending: number } };
            }).advisorWorld?.state;
            if (!state?.ready || !state.settled || state.pending !== 0) return 0;
            captureStreamingQuiesced = true;
            const token = ++captureRenderToken;
            if (freezeAfterFrame) {
              // Software WebGPU: finish ONE genuine PlayCanvas frame, then
              // stop new GPU submissions during browser compositor readback.
              // WebGL2 must keep presenting while only streaming is held.
              app.once("postrender", () => {
                // postrender fires before WebGPU submits the current frame.
                // Do not stop submissions until the following browser frame,
                // after the real rendered canvas had a chance to reach Chrome's
                // compositor. An earlier stop stranded 0-frame PNG evidence.
                requestAnimationFrame(() => {
                  if (captureStreamingQuiesced && token === captureRenderToken) {
                    paintedToken = token;
                    app.autoRender = false;
                  }
                });
              });
              app.renderNextFrame = true;
            }
            return token;
          },
          get paintedToken() { return paintedToken; },
          resumeStreaming() {
            // Invalidate a delayed one-shot callback before restoring normal
            // streaming and real-time rendering, including after capture errors.
            ++captureRenderToken;
            captureStreamingQuiesced = false;
            app.autoRender = true;
          },
        };
      })()
    : undefined;
  // Read-only diagnostic interface for deterministic generation and browser verification.
  Object.defineProperty(window, "advisorWorld", {
    value: {
      seed: WORLD_SEED,
      ...(residenceLocalEvidence ? {publicSignEvidence:()=>publicSignScene?.evidence()??{rows:[],draws:0,triangles:0,bytes:0,uploads:0}}:{}),
      ...(residenceLocalEvidence ? {forestFungalEvidence:()=>({activation:forestFungalActivation,presented:themedScene?.fungalPresented()??[],sources:exteriorThemedSources.flatMap(s=>s.props.filter(p=>p.art.family==="fungal")),lights:themedScene?.evidence().fungalLightIds??[]})}:{}),
      ...(residenceLocalEvidence ? {marshDriftwoodEvidence:()=>({activation:marshNativeActivation,presented:themedScene?.marshPresented()??[],sources:exteriorThemedSources.flatMap(s=>s.props.filter(p=>p.marshReplacement).map(p=>({id:p.id,x:p.x,z:p.z,receipt:p.marshReplacement,stock:p.art})))})}:{}),
      ...(residenceLocalEvidence ? {marketDressingEvidence:()=>({owners:exteriorThemedSources.length,graphics:themedScene?.evidence()}),themedDressingEvidence:()=>({owners:[...residenceSourceRoster,...exteriorThemedSources].map(t=>t.id),graphics:themedScene?.evidence(),residenceBounce:bounceReceipt,residenceWindowContact:windowContactReceipt,enclosedContact:contactScene?.evidence()})}:{}),
      ...(residenceLocalEvidence ? { residencePrewarmEvidence: () => ({
        completed: residencePrewarmCompleted, last: lastResidencePrewarm ?? null,
        intentPending:Boolean(pendingResidenceDoor), roadPrepared:residenceDraw?.road!==undefined,
        cameraAccess:residenceCameraGrant?.result??null,
        currentFrameUploads:uploadsThisFrame,
        physicsPilot:activePropsPilot?.pilot.report(),
        physicsReach:lastPilotPushProbe,
        dressingStream:residenceDraw?.dressingStream?.evidence()??null,
        entranceHinge:residenceDraw?.exteriorHinge?{angle:residenceDraw.exteriorHinge.state.angle,visible:residenceDraw.exteriorHinge.entity.enabled&&residenceDraw.entity.enabled}:null,
        roomHinges:residenceDraw?[...residenceDraw.hinges].map(([key,h])=>({key,angle:h.state.angle,target:h.state.target,visible:h.entity.enabled&&residenceDraw!.entity.enabled})):[],
        opened:residenceOpenDraw?{id:residenceOpenDraw.id,key:residenceOpenDraw.key,serial:residenceOpenDraw.serial,clippedRoadTriangles:residenceOpenDraw.road?.triCount??0}:null,
        draw:residenceDraw?{id:residenceDraw.id,key:residenceDraw.key,
          serial:residenceDraw.serial,bytes:residenceDraw.bytes}:null,
      }) } : {}),
      ...(residenceLocalEvidence ? {caveEntranceEvidence:()=>{
        const frame=inspection?.frame,d=currentCaveDraw(frame);
        return {opened:d?.open??false,section:d?.currentSection??null,side:d?.motion?.currentSide()??"surface",
          mouth:d?.target.receipt.interiorId??pendingCaveDoor?.receipt.interiorId??null,
          geometryPrepared:Boolean(d?.terrainCut&&d?.shell),extensionId:d?.themedSection.extensionId??null,dungeonArchetype:d?.plan.dungeonArchetype??null,dungeonLights:d?.themedSection.dungeonLights.length??0,dungeonLightMaxRouteGapM:d?.themedSection.dungeonLightMaxRouteGapM??null,serial:d?.target.serial??null,surfacePaused:deepSurfacePaused,sunShadows:sun.light!.castShadows,
          pending:Boolean(pendingCaveDoor),failure:caveFailure?.receipt.interiorId??null,
          lookout:currentMineLookout()?.mouth.interiorId??null,lookoutCoverageReady:Boolean(currentMineLookoutUniforms()),
          lookoutCoarseBackfaceCull:coarseTerrainMaterial?.cull===pc.CULLFACE_BACK,
          candidates:inspection?caveApproaches(inspection).map(x=>({id:x.target.receipt.interiorId,d:x.candidate.distanceSquaredM})):[]};
      }} : {}),
      globeStarEvidence:()=>globe?.starEvidence(),
      nightStarEvidence:nightStars.evidence,
      fpsSunGlareEvidence:sunGlare.evidence,
      graphicsEvidence:()=>({preferences:{...graphicsPreferences},
        ratio:app.graphicsDevice.maxPixelRatio, nativeRatio:devicePixelRatio||1,
        coverage:coverageTiles.map(t=>({key:t.key,minX:t.minX,minZ:t.minZ,size:t.size})), coverageComplete}),
      inspectionEvidence:()=>({
        enabled:inspectionInputSupported||phoneInspectionSupported||tvEnabled,
        mode:inspection&&(inspection.touch||inspectionLock?.phase==="map")?"immersive":inspectionLock?.phase??"map", armed:inspectionArmed,
        projection:camera.camera!.projection===pc.PROJECTION_PERSPECTIVE?"perspective":"orthographic",
        fovDeg:camera.camera!.fov,
        horizontalFovDeg:inspection?2*Math.atan(1/camera.camera!.projectionMatrix.data[0])*180/Math.PI:null,
        verticalFovDeg:inspection?2*Math.atan(1/camera.camera!.projectionMatrix.data[5])*180/Math.PI:null,
        farM:inspection?camera.camera!.farClip/elevationToRenderY(1):null,
        shadowDistanceM:inspection&&sunLight?sunLight.shadowDistance/elevationToRenderY(1):null,
        emergencyRootVisible:Boolean(tileCache.get(tileAt(0,0,0).key)?.entity.enabled),
        map:{x:view.x,z:view.z,halfHeight:view.halfHeight,yaw:view.yaw},
        pose:inspection?.pose??null, source:inspection&&inspectionViewPoint(inspection.frame,inspection.pose),
        eyeM:inspection?inspectionViewLine(inspection.frame,inspection.pose).eyeM:null,
        forestDetailTiles: [...activeFpsForest],
        forestDetailTrees: [...activeFpsForest].reduce((count,key)=>count+(tileCache.get(key)?.fpsForest?.treeCount??0),0),
        forestTrunkContacts: [...activeFpsForest].flatMap(key=>{const r=tileCache.get(key),f=r?.fpsForest;
          return r?.entity.enabled&&f?.contact&&f.replacement.enabled&&f.serial===r.serial?[{key,serial:r.serial,trees:f.contact.ranges.length/2,bytes:f.contact.bytes,indexCount:f.mesh.primitive[0].count}]:[];}),
        forestTrunkDeferred:deferredFpsForest.size,
        direction:{x:camera.forward.x,y:camera.forward.y,z:camera.forward.z},
        ...(residenceLocalEvidence?{entryCheck:(()=>{
          const plan=inspectionEntryProbe?.plan;
          const needed=plan?.kind==="door"?plan.tiles.map(tile=>tile.key):inspectionFocusKeys;
          return {kind:plan?.kind??null,
            code:plan?.kind==="door"?plan.code:null,
            total:needed.length,missing:needed.filter(key=>{
              const owner=tileCache.get(key);
              return !owner?.entity.enabled||!inspectionDetail?.get(key,owner.serial);
            }).length,hint:inspectionHint?.textContent??"",pointerLocked:document.pointerLockElement===canvas,candidates:residenceEntryReceipts??[]};
        })()}:{}),
        entryDoor:inspection&&inspectionEntryProbe?.plan.kind==="door"
          ? {code:inspectionEntryProbe.plan.code,...inspectionEntryProbe.plan.door}:null,
        coherent:coverageComplete&&!lodTransition,
        tiles:inspectionFocusKeys.length,
        indexed:inspectionFocusKeys.filter(key=>{
          const row=tileCache.get(key);
          return row?.entity.enabled&&inspectionDetail?.get(key,row.serial);
        }).length,
        bytes:inspectionDetail?.bytes??0, receipts:inspectionCachedSourceBytes,
        motionSeconds:inspection?.motionSeconds??0, movementSeconds:inspection?.movementSeconds??0,
      }),
      leafyFpsPilotEvidence:leafyFpsDiagnostic?()=>[...tileCache].flatMap(([key,r])=>{
        if(!r.entity.enabled)return [];
        return ["fpsNature","fpsMidNature","fpsDistantCanopy","nature"].flatMap(name=>{
          const child=r.entity.findByName(name) as pc.Entity|null;
          const instance=child?.render?.meshInstances[0];
          const mesh=instance?.mesh;
          if(!child?.enabled||!instance||!mesh)return [];
          const ends=fpsLeafyDensityEnds.get(mesh);
          return [{key,name,cutout:instance.material===foliageCardMaterial||instance.material===animatedLeafyCardMaterial,
            wind:instance.material===animatedLeafyCardMaterial, indexCount:mesh.primitive[0].count,
            fullIndexCount:ends?.[ends.length-1]??mesh.primitive[0].count,
            promoting:fpsForestPromotions.has(key)}];
        });
      }):undefined,
      leafyShadowPilot:leafyFpsDiagnostic?(cast?:boolean)=>{
        const p=camera.getPosition(), result=[];
        for(const [key,r] of tileCache){
          if(!r.entity.enabled)continue;
          for(const name of ["fpsNature","fpsMidNature"]){
            const child=r.entity.findByName(name) as pc.Entity|null;
            const mesh=child?.render?.meshInstances[0];
            if(!child?.enabled||!mesh||mesh.material!==animatedLeafyCardMaterial)continue;
            if(typeof cast==="boolean")child.render!.castShadows=cast;
            const a=mesh.aabb,c=a.center;
            const closest=Math.hypot(Math.max(0,Math.abs(p.x-c.x)-a.halfExtents.x),
              Math.max(0,Math.abs(p.z-c.z)-a.halfExtents.z))/elevationToRenderY(1);
            result.push({key,name,cast:child.render!.castShadows,closest,
              center:[c.x,c.y,c.z],eye:[p.x,p.y,p.z]});
          }
        }
        return {casters:result.sort((a,b)=>a.closest-b.closest),sun:sun.light!.castShadows};
      }:undefined,
      pinLeafyWindOnly:leafyFpsDiagnostic?(phase:number)=>{
        if(!animatedLeafyCardMaterial||!Number.isFinite(phase))return false;
        fpsLeafyPhaseOverride=phase;
        return true;
      }:undefined,
      groundBillboards:()=>groundBillboards?.evidence()??null,
      /** Read-only: is the canopy breeze actually wired into the loaded scene?
       * Counts are taken where the meshes and vertex streams are created, so this
       * reports what was really uploaded rather than what was intended. */
      foliageEvidence:()=>({
        phase: leafSwayPhaseOverride ?? windPhase(performance.now()/1000),
        foliageMaterialBound: !!foliageMaterial,
        woodlandCardMaterialBound: !!woodlandCardMaterial,
        ...foliageUploadStats,
        mode: leafSwayPhaseOverride === null ? "live" : "pinned",
      }),
      /** Evidence only: pin the breeze to an exact phase (radians), or null for real
       * time, so a capture can inspect the wrap at 599.99 s and 600.01 s instead of
       * waiting ten minutes for it. */
      setWindPhaseForEvidence:(phase:number|null)=>{
        groundBillboards?.setSyntheticPhase(phase);
        // Pin the tree-canopy breeze to the same exact phase, so a capture can
        // compare two angles without waiting for real time to drift.
        leafSwayPhaseOverride = typeof phase === "number" && Number.isFinite(phase) ? phase : null;
        if (foliageMaterial && leafSwayPhaseOverride !== null)
          foliageMaterial.setParameter("leafSwayPhase", leafSwayPhaseOverride);
        if (woodlandCardMaterial && leafSwayPhaseOverride !== null)
          woodlandCardMaterial.setParameter("leafSwayPhase", leafSwayPhaseOverride);
        return groundBillboards?.evidence()??null;
      },
      /** The continuous breeze phase a real-time second count produces. */
      windPhaseAt:(seconds:number)=>windPhase(seconds),
      fieldCrops:()=>fieldCrops?.evidence()??null,
      workerSeeds: () => Object.fromEntries(workerSeeds),
      workerClockOrigins: () => ({pageEpochMs:ACTIVE_EPOCH_MS,workers:Object.fromEntries(workerClockOrigins)}),
      chimneySmoke:()=>({visible:!!smokeScene&&smokeMouths.length>0,mouths:smokeMouths,...smokeScene?.evidence()}),
      wildlifeReaction:()=>wildlifeReaction.evidence(),
      wolfScene: () => wolfGame ? {...wolfGame.evidence(),foregroundReused:wolfForegroundReused,preparedBytes:wolfPreparedBytes}:null,
      crowScene: () => crowScene ? {...crowScene.evidence(),nativeReceipts:crowReceipts?.evidence()}:null,
      eagleScene: () => eagleScene ? {...eagleScene.evidence(),nativeSupportMatches:eagleNativeSupportMatch}:null,
      rabbitScene: () => rabbitScene?.evidence() ?? null,
      duckScene: () => duckScene?.evidence() ?? null,
      pigeonScene: () => pigeonScene?.evidence() ?? null,
      gazelleScene: () => gazelleScene?.evidence() ?? null,
      dogScene: () => ({scene:dogScene?.evidence()??null,feed:dogGameFeed?.evidence()??null}),
      frogScene: () => frogScene?.evidence() ?? null,
      campaign: () => campaignIdentity ? { id: campaignIdentity.id, seed: campaignIdentity.seed, createdAtMs: campaignIdentity.createdAtMs } : null,
      /**
       * Read-only view of the durable campaign history (WP-S010-008-003). Reports
       * what is actually stored, including whether a write failed, so a reload
       * can be proved to replay the same changes exactly once.
       */
      campaignJournal: () => ({
        campaignId: campaignJournal.campaignId,
        eventCount: campaignJournal.events.length,
        events: campaignJournal.events.map((event) => ({
          id: event.id, type: event.type, tick: event.tick, subject: event.subject,
        })),
        status: { ...journalStatus },
      }),
      /** Read-only: why the last stored history replay was refused, if it was. */
      journalReplayProblem: () => simulation.lastReplayProblem ?? null,
      /**
       * Evidence-only: reproduce device loss/restore without a real driver reset.
       * Fires the same engine events the app handles, so the recovery path under
       * test is the real one. Never used by gameplay.
       */
      simulateDeviceLoss: () => {
        const device = app?.graphicsDevice;
        if (!device) return false;
        (device as unknown as { fire: (name: string, ...args: unknown[]) => unknown }).fire("devicelost");
        return true;
      },
      simulateDeviceRestore: async () => {
        const device = app?.graphicsDevice;
        if (!device) return false;
        (device as unknown as { fire: (name: string, ...args: unknown[]) => unknown }).fire("devicerestored");
        return true;
      },
      rendererRecovery: () => ({
        lossCount: rendererLossCount,
        phase: rendererState.phase,
        last: lastRendererRecovery ?? null,
        lastAt: lastRendererRecoveryAt,
        pendingLossSnapshot: pendingLossSnapshot ?? null,
        preservedNow: currentPreservedState(),
      }),
      /**
       * Read-only asset accounting for the ledger (WP-S009-003-001). Counts the
       * textures and meshes the app actually loaded, so classes that were
       * previously "unmeasured" become measured. Never mutates anything.
       */
      assetBytes: () => measureAssetBytes(),
      /** Read-only engine VRAM counters, or null when unavailable. */
      deviceVram: () => measureDeviceVram() ?? null,
      capturePresentation,
      /**
       * Read-only occupancy-light evidence: which rendered buildings currently
       * show window glow and where they are. Never an input to the decision.
       */
      get nightLighting() {
        return Object.freeze({
          night: buildingGlowStats.night,
          lit: buildingGlowStats.lit,
          renderedTiles: buildingGlowStats.rendered,
          tiles: buildingGlowStats.tiles,
          buildings: buildingGlowEvidence.slice(0, 24),
          ...(residenceLocalEvidence?{paneCircuits:paneCircuitEvidence}:{}),
        });
      },
      cellAt,
      cellSeed,
      /**
       * Read-only evidence: what Simulation says ONE resident is doing at this
       * exact Fantasy tick, plus the tick used. Lets a card be compared with the
       * authority instead of trusting the rendered text.
       */
      localStreetAtFocus:():LocalRoadState=>localRoadControl?.inspect()??{state:"read-only"},
      acceptLocalStreetClosure:(id:string,blocked:boolean):LocalRoadState=>
        typeof id==="string"&&typeof blocked==="boolean"?localRoadControl?.change(id,blocked)??{state:"read-only"}:{state:"invalid"},
      residentRoadClosureEvidence:()=>simulation.residentRoadClosureEvidence,
      residentFocusPreview: residentFocusPreview ? (code?: string) => ({
        saveStatus: focusSaveStatus,
        tracked: simulation.residentFocusWalkCount,
        trackedForCode: code ? simulation.carriesResidentFocusWalk(code) : undefined,
        candidateCount: residentQueries.latest?.residents.length ?? 0,
        drawn: code ? [...actorResidents].filter(([entity,r])=>entity.enabled && r.code===code)
          .map(([entity])=>actorSources.get(entity)) : undefined,
      }) : undefined,
      residentNow(code: string) {
        const resident = simulation.projectedResidentByCode(code);
        if (!resident) return null;
        return {
          tick: simulation.tick,
          name: resident.name,
          task: resident.task,
          activity: resident.activity,
          activityStart: resident.activityStart,
          activityEnd: resident.activityEnd,
          activityProgress: resident.activityProgress,
          indoors: resident.indoors,
          grounded: resident.grounded,
          route: resident.route,
          x: resident.x, z: resident.z,
        };
      },
      /**
       * Evidence-only: run the SAME advice the "Suggest a site visit" control
       * runs — `simulation.considerAdvisorSiteVisit(code)` through the host
       * executor that also persists the result — and report the truthful
       * message. It grants no new authority: Simulation validates the corridor,
       * every road leg and the resident's own choice exactly as it does for a
       * player tap. Used only by evidence scripts; gameplay never calls it.
       */
      async evidenceSuggestSiteVisit(code: string) {
        if (!adviseExecutor) return { started: false, message: "The simulation is still starting." };
        return adviseExecutor(code);
      },
      /**
       * Read-only evidence hook: the evening anchors the REAL day planner will
       * use for this resident, including any Advisor preference. It resolves the
       * same plan the Simulation walks, and moves nobody.
       */
      eveningPlanFor(code: string) {
        const foundation = simulation.residentIdentityByCode?.(code);
        if (!foundation) return null;
        const place = places.find((entry) => entry.code === code.replace(/\/RESIDENT\/\d+$/, ""));
        if (!place) return null;
        const lon = place.canonicalPosition.lon;
        const day = localDayIndex(simulation.tick, lon);
        const weekday = localWeekday(simulation.tick, lon);
        const subject = { code: foundation.code, role: foundation.role, ageGroup: foundation.ageGroup, guardShift: foundation.guardShift };
        const plan = dailyPlan(subject, foundation.traits, day, weekday, false, eveningAdviceFor(code));
        const advice = eveningAdviceFor(code);
        return {
          advice: advice?.destination ?? null,
          day,
          evening: plan
            .filter((entry) => entry.start >= 17 * 3600 && entry.start < 24 * 3600)
            .map((entry) => ({ at: entry.start / 3600, kind: entry.kind, anchor: entry.anchor })),
        };
      },
      lightingEvidenceAtSource(x:number,z:number) { return featuresFor(tileForPosition(x,z,15)).filter(f => f.kind === "street-lamp"); },
      buildingEvidenceAtSource(x: number, z: number) {
        return featuresFor(tileForPosition(x, z, 9)).filter(feature => feature.widthM !== undefined).map(feature => ({
          code: feature.code, kind: feature.kind, x: feature.x, z: feature.z,
          widthM: feature.widthM, depthM: feature.depthM, house: feature.house,
          footprintAreaM2: feature.widthM! * feature.depthM!,
          storeys: feature.house?.storeys ?? (feature.kind === "keep" ? 3 : feature.service === "inn" ? 2 : 1),
        }));
      },
      wilderness: { nearby:nearbyWilderness },
      geography: { continents, countries, cities, villages, roads, roadJunctions, roadConnections, roadNetwork: roadNetworkTelemetry, population: macroPopulationSummary },
      continuity: { inspect: inspectRegion, terrainQuery, telemetry: () => ({ ...continuityTelemetry(), worker: continuityWorkerState }), clearDetail: clearContinuityDetail, setOverlay: setContinuityOverlay },
      hydrology: { topology: hydrologyTopology, access: freshwaterAccessAt, lakes: macroLakes, mountains: mountainSystems, anchors: finalSurfaceEvidenceAnchors, recipes: drainageRecipes, sampleSource: naturalSurfaceAt, toLonLat: sourceToLonLat, telemetry: hydrologyTelemetry },
      clock,
      /**
       * Evidence-only: pin Fantasy Time to a specific hour so a capture cannot
       * land at night. `hour` is 0-24 in realm time. Passing `undefined` resumes
       * flowing time. Never affects gameplay and is never persisted.
       */
      setEvidenceTick(hour: number | undefined) {
        if (hour === undefined) {
          // Release: keep the instant the world reached, expressed as an offset on
          // the real clock, so Fantasy Time resumes flowing from there instead of
          // the world being stranded ahead of the clock it is displayed against.
          const nowTick = clock.tickAt(Date.now()), reached = effectiveTick(Date.now());
          evidenceTickShift = Math.max(evidenceTickShift, reached - nowTick);
          evidenceTickPinned = undefined;
          lastSimulationRealSecond = -1;
          return true;
        }
        if (!Number.isFinite(hour) || hour < 0 || hour > 24 || !evidenceAllowsPin(evidenceClock)) return false;
        evidenceClock = applyEvidencePin(evidenceClock, hour);
        if (residentFocusSavePreview) {
          writeFocusSave = undefined;
          focusSaveStatus = "disabled — evidence clock";
        }
        // Move FORWARD to the next occurrence of the requested hour. Authoritative
        // Simulation time is monotonic, so a pin that asked to go backwards used to
        // clamp while the local-time label still followed the request — producing
        // evidence where the two clocks disagreed. Always stepping forward keeps
        // every later capture consistent with the tick actually in force. The
        // delta is measured from the tick the world is RUNNING (a previous pin
        // included), or a second pin silently does nothing.
        const baseTick = effectiveTick(Date.now());
        const currentSecond = fantasySecondOfDay(baseTick);
        const targetSecond = Math.round(hour * 3600) % FANTASY_DAY_SECONDS;
        const deltaSeconds = (targetSecond - currentSecond + FANTASY_DAY_SECONDS) % FANTASY_DAY_SECONDS;
        evidenceTickPinned = Math.max(0, baseTick + deltaSeconds);
        lastSimulationRealSecond = -1;
        return true;
      },
      /**
       * Evidence-only: pin the render scale so adaptive resolution cannot
       * silently downscale a captured image. A slow software GPU legitimately
       * lowers the ratio to protect frame rate, but evidence must show the
       * native-resolution picture. Gameplay never calls this.
       */
      setEvidenceRenderScale(scale: number | undefined) {
        if (scale === undefined) { evidenceRenderScale = undefined; return true; }
        if (!Number.isFinite(scale) || scale <= 0 || scale > 4) return false;
        evidenceRenderScale = scale;
        return true;
      },
      planet: {
        radius: CANONICAL_PLANET_RADIUS,
        circumference: CANONICAL_PLANET_CIRCUMFERENCE,
        renderRadius: PLANET_RADIUS,
        flatToLonLat,
        lonLatToFlat,
      },
      handoff: {
        localHalfHeight: HANDOFF_LOCAL_HALF_HEIGHT,
        globeHalfHeight: HANDOFF_GLOBE_HALF_HEIGHT,
      },
      surface: {
        sample(lon: number, lat: number) {
          const point = lonLatToFlat(lon, lat), elevation = heightAt(point.x, point.z);
          return { ...climateSampleAt({lon, lat}, elevation), albedo: terrainTint(point.x, point.z, 32, elevation) };
        },
      },
      setHalfHeight(height: number) {
        navigate(view.x, view.z, height);
      },
      setBridgeInspectionAngle(enabled: boolean) {
        setTerrainReliefView(enabled);
      },
      navigation: {
        surfaceAtScreen,
        projectGround: projectTransportGround,
        setFocus(lon: number, lat: number) {
          if (lat > Math.PI / 2) notePoleLimit("north");
          else if (lat < -Math.PI / 2) notePoleLimit("south");
          const p = lonLatToFlat(lon, lat);
          navigate(p.x, p.z);
        },
        forceRebase() {
          if (rebaseRenderFrame(true)) updateCamera();
        },
      },
      renderer: rendererState,
      /** Read-only resident query lifecycle. An unfinished snapshot shows up as
       * "busy forever, nothing ready, no error", which has several possible causes
       * that look identical from the outside. This reports the actual state of every
       * shard: never handed to a worker, handed but unanswered, or answered and
       * rejected as no longer describing the current view. Pure observation. */
      residentBatchEvidence() {
        // Same derivation as the frame diagnostics: the current close-view request
        // and whether the queue already holds facts that answer it.
        const mode = residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready),
          request = mode.inspect
            ? residentRequestForView(simulation.tick, residentQueryLimitForView(mode.actors), mode.actors)
            : undefined,
          viewReady = !request || residentQueries.readyFor(request.key, request.tick);
        return {
          viewReady,
          factStatus: !request ? "not-requested"
            : viewReady ? "ready" : !ready ? "pending-world"
              : residentQueries.busy ? "pending-worker" : "pending-dispatch",
          workers: {
            total: workers.length, idle: idleWorkers.length, generating: inFlight,
            uploads: uploads.length, residentOccupied: residentRunningWorkers(),
            warmed: [...warmedResidentWorkers],
          },
          queue: residentQueries.lifecycleEvidence(),
          batches: [...residentBatches.values()].map(batch => ({
            id: batch.job.id, key: batch.job.key, tick: batch.job.tick,
            actors: !!batch.job.actors, shards: batch.count,
            handedToWorker: batch.count - batch.unsent.size, answered: batch.completed.size,
            /** Worker ids still waiting for a free worker: a shard listed here was
             * never sent, so its batch cannot complete no matter how long it waits. */
            waitingForWorker: [...batch.unsent],
            ageMs: Math.round(performance.now() - batch.dispatchedAtMs),
          })),
        };
      },
      /** On-demand current active chatter receipt, not a pairing input or a
       * simulation mutation. The ordinary public witness can check real feet,
       * painted heads and the exact speaker without guessing from a bubble. */
      /** Read-only independent indoor visual receipt; exterior evidence is unchanged. */
      homeResidentVisualEvidence(){
        const result=homeResidentEvidence,actor=homeResidentActor;
        if(!result||!actor?.enabled||!hasResidentMesh(actor))return null;
        const actual=actor.getLocalPosition(),expected=renderFrame.sourceToRender(result.world.x,result.world.z,result.world.y);
        const rect=canvas.getBoundingClientRect(),head=new pc.Vec3(),screen=new pc.Vec3();
        characterVisuals.headPoint(actor,head);camera.camera?.worldToScreen(head,screen);
        const onScreen=!!camera.camera&&residentInFrontOfCamera(actor)&&screen.x>=0&&screen.x<=rect.width&&screen.y>=0&&screen.y<=rect.height;
        return {code:result.resident.code,roomKey:result.pose.roomKey,floor:result.pose.floor,phase:result.pose.phase,onScreen,screen:{x:screen.x,y:screen.y},
          source:result.world,enabled:true,drawable:true,actualRender:{x:actual.x,y:actual.y,z:actual.z},
          gapM:Math.hypot(actual.x-expected.x,actual.y-expected.y,actual.z-expected.z)*CANONICAL_METRES_PER_SOURCE_UNIT,
          duplicateStreet:actors.some(a=>a.enabled&&actorResidents.get(a)?.code===result.resident.code)};
      },
      ambientChatterEvidence(){
        const codes=[...chatter.activeCodes],m=CANONICAL_METRES_PER_SOURCE_UNIT,rect=canvas.getBoundingClientRect();
        const pair=codes.flatMap(code=>{
          const actor=actors.find(a=>a.enabled&&actorResidents.get(a)?.code===code&&actorSources.has(a));
          if(!actor||!camera.camera)return [];
          const resident=actorResidents.get(actor)!,pos=actor.getPosition(),head=new pc.Vec3(),screen=new pc.Vec3();
          characterVisuals.headPoint(actor,head);camera.camera.worldToScreen(head,screen);
          return [{code,name:resident.name,grounded:resident.grounded,indoors:resident.indoors,drawable:hasResidentMesh(actor),
            physical:{x:pos.x*m,y:pos.y*m,z:pos.z*m},head:{x:screen.x+rect.left,y:screen.y+rect.top},source:actorSources.get(actor)}];
        });
        const bubble=document.querySelector<HTMLElement>("#ambient-chatter .chat-bubble:not([hidden])");
        return {codes,pair,mounted:chatter.mounted,...chatter.presentation,speakerCode:bubble?.dataset.speakerCode??null,body:bubble?.textContent??null,
          nativePairClear:inspection?chatterPairMemo?.clear??null:null};
      },
      /** Read-only: every actor currently drawn, beside its authoritative
       * Simulation state at this Fantasy Time. The single source of truth for
       * "is this drawn NPC where and when they should be?", so a placement bug is
       * measured from the running world instead of inferred from a screenshot. */
      drawnActorEvidence() {
        const place = nearestPlace(view.x, view.z);
        const gates = place ? settlementExteriorFor(place).gates : [];
        const postDistance = (x: number, z: number) => {
          let best = Infinity;
          for (const gate of gates) for (const post of (gate.guardPosts.length ? gate.guardPosts : [gate]))
            best = Math.min(best, Math.hypot(post.x - x, post.z - z));
          return Number.isFinite(best) ? best : null;
        };
        return actors.filter(actor => actor.enabled).map(actor => {
          const drawn = actorResidents.get(actor);
          const authoritative = drawn ? simulation.projectedResidentByCode(drawn.code) : undefined;
          const source = actorSources.get(actor);
          return {
            code: drawn?.code ?? null,
            name: authoritative?.name ?? drawn?.name ?? null,
            role: authoritative?.role ?? null,
            /** What the card/panel would say right now. */
            activity: authoritative?.activity ?? null,
            indoors: authoritative?.indoors ?? null,
            grounded: authoritative?.grounded ?? null,
            /** True when this actor should not be drawn at all. */
            shouldBeHidden: authoritative ? !authoritative.grounded || authoritative.indoors : null,
            /** Drawn vs authoritative position, in source units. A non-zero value
             * means the sprite does not stand where Simulation puts the person. */
            drawnAt: source ? { x: source.x, z: source.z } : null,
            authoritativeAt: authoritative ? { x: authoritative.x, z: authoritative.z } : null,
            driftSourceUnits: source && authoritative
              ? Math.hypot(wrapSourceX(source.x - authoritative.x), source.z - authoritative.z) : null,
            distanceToNearestGatePost: source ? postDistance(source.x, source.z) : null,
          };
        });
      },
      /** Read-only, bounded actual gate-watch visual proof, in source space.
       * The watch roster is calculated by Simulation, never from the actor pool.
       * Screenshot jobs compare that real duty with actually enabled sprites. */
      gateWatchEvidence() {
        const place = nearestPlace(view.x, view.z);
        if (!place) return null;
        // The duty radius must be the one that decided which residents were
        // streamed at all (see residentRequestForView): the longitude-adjusted
        // viewport, not the raw source bounds. Using the unadjusted bounds made
        // a watch member standing a visible post report itself off duty at close
        // zoom, contradicting the coverage the same call returns.
        const bounds = viewBounds(view),
          lonScale = Math.max(.02, Math.abs(Math.cos(flatToLonLat(view.x, view.z).lat))),
          radius = Math.hypot(bounds.rx / lonScale, bounds.rz) * 1.1,
          dutyCodes = dutyGuardCodesNearView(place, simulation.tick, view.x, view.z, radius),
          displayed = actors.filter(actor => actor.enabled)
            .map(actor => ({ actor, resident: actorResidents.get(actor) }))
            .filter(entry => !!entry.resident && dutyCodes.includes(entry.resident.code))
            .map(entry => ({
              code: entry.resident!.code,
              x: entry.resident!.x, z: entry.resident!.z,
              mesh: hasResidentMesh(entry.actor),
            }));
        // Every actually drawn watch member, on duty or not, with the schedule
        // interval it was drawn from and the world's own local second. A guard
        // standing at a post outside its duty window is a defect the roster
        // alone cannot reveal, so it is reported here instead of hidden by the
        // duty-code filter above.
        const localSecond = localSecondOfDay(simulation.tick, place.canonicalPosition.lon);
        const renderedGuards = actors.filter(actor => actor.enabled)
          .map(actor => actorResidents.get(actor))
          .filter(resident => resident?.role === "guard")
          .map(resident => ({
            code: resident!.code,
            shift: resident!.guardShift ?? null,
            task: resident!.task,
            activity: resident!.activity,
            indoors: resident!.indoors,
            activityStart: resident!.activityStart,
            activityEnd: resident!.activityEnd,
            activityProgress: resident!.activityProgress,
            onDuty: dutyCodes.includes(resident!.code),
            // A watch may run past midnight; its interval then continues at the
            // start of the next local day, so a wrapped end must be tested as a
            // wrap and not as an earlier cut-off.
            inDutyWindow: resident!.activity === "guard"
              ? resident!.activityEnd > 86_400
                ? localSecond >= resident!.activityStart ||
                  localSecond < resident!.activityEnd - 86_400
                : localSecond >= resident!.activityStart && localSecond < resident!.activityEnd
              : undefined,
          }));
        return { place: place.name, tick: simulation.tick,
          localSecond, localClock: clockLabel(localSecond),
          // How far the drawn actor facts lag behind authoritative time, against
          // the bound beyond which they are re-derived at the current tick. A lag
          // inside the bound is worker latency; a lag past it would have been able
          // to display a duty the world has already left.
          snapshotTick: residentQueries.latest?.tick ?? null,
          snapshotLagTicks: residentQueries.latest === undefined ? null
            : simulation.tick - residentQueries.latest.tick,
          snapshotMaxLagTicks: RESIDENT_SNAPSHOT_MAX_LAG_TICKS,
          halfHeight: view.halfHeight, viewport: { width: innerWidth, height: innerHeight },
          coverage: guardCoverageAt(place, simulation.tick).map(gate => ({
            gateIndex: gate.gateIndex, required: gate.required,
            onDuty: gate.onDuty, missing: gate.missing,
          })), dutyCodes, displayed, renderedGuards };
      },
      /** The same real selected resident/feet and depth-tested mesh that the
       * screenshot tool photographs. No DOM proxy or camera-owned position.
       * This is read-only: it cannot create actors, move feet or select NPCs. */
      residentFootRingEvidence() {
        const code = npcPopupCode(),
          actor = code
            ? actors.find(candidate => candidate.enabled &&
                actorResidents.get(candidate)?.code === code)
            : undefined,
          ringMeshes = selectedFootRing.render?.meshInstances ?? [];
        return {
          code,
          actorCode: actor ? actorResidents.get(actor)?.code : null,
          shown: !!actor && selectedFootRing.enabled &&
            !!selectedFootRing.render?.enabled &&
            ringMeshes.some(mesh => mesh.visible),
          grounded: !!actor && selectedFootRing.getLocalPosition().equals(actor.getLocalPosition()),
          // Compare the *actual* rendered actor foot to the same SEED-owned
          // composed ground/deck used by movement, not only to its marker ring.
          // Read-only evidence: neither picking nor this probe moves a resident.
          surfaceContact: (() => {
            const source = actor ? actorSources.get(actor) : undefined;
            if (!actor || !source) return null;
            const surface = finalSurfaceAt(source.x, source.z);
            const expected = renderFrame.sourceToRender(source.x, source.z, surface.surfaceHeight);
            const actual = actor.getLocalPosition();
            return {
              source: { ...source }, surfaceHeight: surface.surfaceHeight,
              groundHeight: surface.groundHeight, deckHeight: surface.deckHeight,
              traversal: surface.traversal, walkable: surface.walkable,
              actualRenderY: actual.y, expectedRenderY: expected.y,
              gapM: Math.hypot(actual.x - expected.x, actual.y - expected.y, actual.z - expected.z) *
                CANONICAL_METRES_PER_SOURCE_UNIT,
            };
          })(),
          depthTest: footRingMaterial.depthTest,
          depthWrite: footRingMaterial.depthWrite,
          meshCount: ringMeshes.length,
        };
      },
      /** On-demand proof that an onscreen, clickable actor maps to its canonical Simulation resident. */
      residentEvidencePick(requireUnobscuredFeet = false, skipCodes: readonly string[] = []) {
        const rect = canvas.getBoundingClientRect(), point = new pc.Vec3(),
          paintedHead = new pc.Vec3(), midpoint = new pc.Vec3();
        for (const actor of actors) {
          const resident = actorResidents.get(actor);
          if (!actor.enabled || !resident || skipCodes.includes(resident.code) ||
              !hasResidentMesh(actor) || !residentInFrontOfCamera(actor)) continue;
          const meshCount = drawableResidentMeshes(actor).length;
          characterVisuals.headPoint(actor, paintedHead);
          midpoint.lerp(actor.getPosition(), paintedHead, .5);
          camera.camera!.worldToScreen(midpoint, point);
          const clientX = rect.left + point.x, clientY = rect.top + point.y;
          if (point.x < 12 || point.y < 12 || point.x > rect.width - 12 || point.y > rect.height - 12) continue;
          if (document.elementFromPoint(clientX, clientY) !== canvas) continue;
          if (pickResidentAt?.(clientX, clientY)?.code !== resident.code) continue;
          if (requireUnobscuredFeet) {
            // WP #550's real resident-foot screenshot must select a canvas
            // pixel that survives the same opaque-structure ray veto as the
            // actual pointer handler. A CPU 44px candidate behind a roof is
            // not a real clickable resident (original capture #791 failed).
            // Normal S006 resident inspection retains its existing behavior.
            const lens = camera.camera!;
            const midDepth = lens.viewMatrix.transformPoint(midpoint, new pc.Vec3()).z;
            const footDepth = lens.viewMatrix.transformPoint(actor.getPosition(), new pc.Vec3()).z;
            if (solidWorldBlocksTap(point.x, point.y,
                residentOcclusionReachDepth(midDepth, footDepth), lens)) continue;
          }
          // Refocus photographic proof on the REAL current resident foot,
          // never on ground behind a painted midpoint along the camera ray.
          const source = actorSources.get(actor);
          if (!source) continue;
          return { code: resident.code, source: { x: source.x, z: source.z },
            homeEntrance: resident.homeEntrance,
            workplace: resident.workplace, task: resident.task, route: resident.route,
            clientX, clientY, tick: simulation.tick, meshCount };
        }
        return null;
      },
      /** On-demand proof that a genuine canvas actor passes the SAME GPU depth
       * and opaque-surface validation as an actual player tap. CPU proximity
       * alone is never sufficient. Selection and Simulation are untouched. */
      async verifiedResidentEvidencePick() {
        if (!verifyResidentAtTap) return null;
        const rejected: string[] = [];
        for (let i = 0; i < actors.length; i++) {
          const pick = this.residentEvidencePick(true, rejected);
          if (!pick) return null;
          const actor = actors.find(candidate => candidate.enabled &&
            actorResidents.get(candidate)?.code === pick.code);
          const resident = actor && actorResidents.get(actor);
          if (resident && await verifyResidentAtTap(resident, pick.clientX, pick.clientY))
            return pick;
          rejected.push(pick.code);
        }
        return null;
      },
      /** Read-only, bounded explanation of why real resident meshes fail a canvas click.
       * The screenshot gate must never substitute these counts for visual evidence. */
      residentEvidenceDiagnosis() {
        const rect = canvas.getBoundingClientRect(), point = new pc.Vec3(),
          paintedHead = new pc.Vec3(), midpoint = new pc.Vec3();
        const counts = { enabled: 0, withResident: 0, withMesh: 0, onScreen: 0, unoccluded: 0, pickMatched: 0 };
        const samples: { index: number; mesh: boolean; x: number; y: number; depth: number; obstruction: string; pickMatched: boolean }[] = [];
        for (const actor of actors) {
          if (!actor.enabled) continue;
          counts.enabled++;
          const resident = actorResidents.get(actor);
          if (!resident) continue;
          counts.withResident++;
          const mesh = hasResidentMesh(actor);
          if (mesh) counts.withMesh++;
          characterVisuals.headPoint(actor, paintedHead);
          midpoint.lerp(actor.getPosition(), paintedHead, .5);
          camera.camera!.worldToScreen(midpoint, point);
          const onScreen = residentInFrontOfCamera(actor) &&
            point.x >= 12 && point.y >= 12 && point.x <= rect.width - 12 && point.y <= rect.height - 12;
          if (onScreen) counts.onScreen++;
          const clientX = rect.left + point.x, clientY = rect.top + point.y,
            obstruction = onScreen ? document.elementFromPoint(clientX, clientY) : null,
            unobstructed = obstruction === canvas,
            pickMatched = mesh && unobstructed && pickResidentAt?.(clientX, clientY)?.code === resident.code;
          if (unobstructed) counts.unoccluded++;
          if (pickMatched) counts.pickMatched++;
          if (samples.length < 8)
            samples.push({ index: resident.index, mesh, x: Math.round(point.x), y: Math.round(point.y),
              depth: Math.round(point.z * 100) / 100, obstruction: !onScreen ? "offscreen" : unobstructed ? "canvas" : obstruction?.id || obstruction?.tagName || "none",
              pickMatched: !!pickMatched });
        }
        return { ...counts, samples };
      },
      get state() {
        const residentMode = residentViewQuery(view.halfHeight, residentInspectorIsOpen(), ready),
          residentRequest = residentMode.inspect ? residentRequestForView(simulation.tick, residentQueryLimitForView(residentMode.actors), residentMode.actors) : undefined,
          residentViewReady = !residentRequest || residentQueries.readyFor(residentRequest.key, residentRequest.tick);
        const flatReady = flatCoverageReady(),
          destinationReady = destinationCoverageReady(flatReady),
          activePreparationWaitMs = handoffWaitingForDestination
            ? handoffPreparationWaitMs +
              performance.now() -
              handoffPreparationStarted
              : handoffPreparationWaitMs,
          readyGeometryBytes = uploads.reduce(
            (sum, upload) => sum + estimateGeometryBytes(upload.data),
            0,
          ),
          surfaceBytes = globe!.stats.textureWidth * globe!.stats.textureHeight * 4,
          assetBytes = measureAssetBytes(),
          deviceVram = measureDeviceVram(),
          resourceLedger = buildLedger({
            cachedGeometryBytes,
            readyUploadBytes: readyGeometryBytes,
            surfaceBytes,
            continuityCpuBytes: continuityRetainedBytes(),
            transientCpuBytes: continuityTransientBytes()+(dogGameFeed?.bytes??0)+wolfRetainedBytes()+inspectionBytes()+billboardWarmBytes(),
            // Measured from the live asset registry, not estimated.
            assetTextureBytes: assetBytes.textures,
            assetMeshBytes: assetBytes.meshes,
            // Authoritative engine VRAM when available; supersedes the
            // narrower texture estimates so nothing is counted twice.
            deviceVramTextures: deviceVram?.textures,
            deviceVramBuffers: deviceVram?.buffers,
          });
        // A model lost during this snapshot can restore 2D immediately.
        // Classify each visible actor once so counters and format agree.
        const visibleResidentActors = actors.filter(actor => actor.enabled);
        const visualSummary = summarizeCharacterPresentations(
          visibleResidentActors, actor => characterVisuals.format(actor),
        );
        return {
          ready,
          error: errorText,
          presentation:
            projectionTransition <= 0.001
              ? "flat"
              : projectionTransition >= 0.999
                ? "globe"
                : "transition",
          surface: { ...SURFACE_PRESENTATION, detailWeight: surfaceDetail, lodBlending: Boolean(lodTransition), textureWidth: globe!.stats.textureWidth, activeTileSizes: [...new Set(activeKeys.map(key => tileCache.get(key)!.tile.size))] },
          scaleLabel: scaleLabelForHalfHeight(view.halfHeight),
          canonicalFootprintM: canonicalFootprintForHalfHeight(view.halfHeight),
          navigation: {
            focus: flatToLonLat(view.x, view.z),
            heading: -view.yaw || 0,
            ruler: { ...rulerState },
            labels: labelState,
            selectedCanonicalId: selectedCode || null,
            poleLimit: {
              side: poleLimit,
              active: Boolean(poleLimit && performance.now() < poleLimitUntil),
              stops: poleStopCount,
            },
          },
          renderFrame: {
            origin: renderFrame.canonicalOrigin,
            focusDistanceM: renderFrame.distanceFromOrigin(view.x, view.z),
            rebaseThresholdM: REBASE_THRESHOLD_M,
            gpuLocalLimitM: GPU_LOCAL_LIMIT_M,
            detailedMaxHorizontalM,
            maxFloat32ErrorM: detailedMaxFloat32ErrorM,
            ...renderFrame.stats,
          },
          handoff: {
            projectionTransition,
            desiredTransition: desiredProjectionTransition,
            active: handoffActive,
            direction: handoffDirection,
            durationMs: handoffActive
              ? performance.now() - handoffRequestedAt
              : handoffDurationMs,
            preparationWaitMs: activePreparationWaitMs,
            blendDurationMs: handoffBlendDurationMs,
            waitingForDestination: handoffWaitingForDestination,
            destinationReady,
            outstandingGeneration: inFlight + uploads.length,
            slowFrames: slowFrameCount,
            droppedFrames: droppedFrameCount,
          },
          globe: {
            passes: globePass,
            complete: globeCoverageReady(),
            fit: globeFit,
            ...globe!.stats,
          },
          performance: {
            backend: device.deviceType,
            deviceClass: streamingBudget.deviceClass,
            budget: { ...streamingBudget },
            // CPU update excludes GPU/browser paint; frame interval is scheduling cadence.
            cpuUpdateMs: cpuUpdateSamples.summary(),
            frameIntervalMs: frameIntervalSamples.summary(),
            cpuFrameMs: cpuFrameSamples.summary(),
            cpuEngineUpdateMs: engineCpuUpdateSamples.summary(),
            cpuRenderMs: cpuRenderSamples.summary(),
            inputHandlerMs: inputHandlerSamples.summary(),
            gpuFrameMs: gpuFrameSamples.samples ? gpuFrameSamples.summary() : null,
            drawCalls: app.stats.drawCallCount,
            drawCallSamples: drawCallSamples.summary(),
            // PlayCanvas release builds cannot count submitted triangles:
            // primitiveCount is unavailable, and terrain mesh totals are not
            // submitted/drawn geometry. Never invent a triangle count.
            triangles: null,
            primitivesSubmitted: app.stats.primitiveCount ?? null,
            entities: app.root.find(() => true).length + 1,
            engineVramBytesEstimated: app.stats.vramTotalBytes,
            longFrameCount: slowFrameCount,
            rendererLossCount,
            // A ready world that submits no draw calls draws only the clear colour:
            // the reported flat dark-green screen. Reported so it can be diagnosed
            // from the running page rather than from a screenshot.
            blankFrames: { consecutive: blindFrameRun, reports: blindFrameReports, last: lastBlindFrame ?? null },
            presentation: projectionTransition <= 0.001 ? "flat" : projectionTransition >= 0.999 ? "globe" : "transition",
            scaleLabel: scaleLabelForHalfHeight(view.halfHeight),
            continuousFootprintM: canonicalFootprintForHalfHeight(view.halfHeight),
            projectionTransition,
            renderScale: app.graphicsDevice.maxPixelRatio / (devicePixelRatio || 1),
            devicePixelRatio: app.graphicsDevice.maxPixelRatio,
            workerMs: { ...workerGenerationSamples.summary(), completed: workerGenerationSamples.samples },
            // Diagnostics only: coverage and detail are different workloads. No samples feed world logic.
            workerPhasesMs: workerPhaseSamples.summary(),
            uploadMs: { ...uploadSamples.summary(), uploadsThisFrame },
            residentQueryMs: residentPhaseTimings.acceptedResponseMs.summary(),
            residentQueryPhases: residentPhaseTimings.summary(),
            residentStartupMilestonesMs: {
              workerReady: workerStartupMs || null,
              coherentTerrainFromWorkerStart: firstCoherentTerrainSinceWorkersMs,
              firstResidentOfferFromWorkerStart: firstResidentOfferSinceWorkersMs,
              firstResidentDispatchFromWorkerStart: firstResidentDispatchSinceWorkersMs,
              firstAcceptedResidentFactFromFirstOffer: firstResidentFactMs,
            },
            residentPickMs: residentPickSamples.summary(),
            firstResidentFactMs,
            residentFactStatus: !residentRequest ? "not-requested" : residentViewReady ? "ready" : !ready ? "pending-world" : residentQueries.busy ? "pending-worker" : "pending-dispatch",
            maxGenerationReadyObserved,
            activePatches: [...tileCache.values()].filter(record => record.entity.enabled).length,
            preparedPatches: uploads.length,
            cachedPatches: tileCache.size,
            pendingGeneration: inFlight,
            readyUploads: uploads.length,
            generationReady: generationReadyInUse(),
            cacheHits,
            cacheMisses,
            evictions,
            cacheTrimEvents,
            cacheTrimmedBytes,
            peakCachePressureBytes,
            discardedPresentationJobs,
            detailGenerationJobs, coverageGenerationJobs, meshGroupUploads,
            activeDetailInstances: activeKeys.map(key=>({key,serial:tileCache.get(key)?.serial})) ,
            cpuResourceBytesEstimated: resourceLedger.cpuBytes,
            gpuResourceBytesEstimated: resourceLedger.gpuBytes,
            combinedResourceBytesEstimated: resourceLedger.combinedBytes,
            resourceLedgerCategories: resourceLedger.categories,
            unmeasuredResourceCategories: resourceLedger.unmeasured,
            resourceEstimateIsLowerBound: resourceLedger.lowerBound,
            transientResourceBytesEstimated: resourceLedger.transientBytes,
            assetBytesByClass: assetBytes.byClass,
            deviceVramMeasured: deviceVram ?? null,
            cacheTrimStartBytes: streamingBudget.cacheTrimStartBytes,
            memoryCeilingBytes: streamingBudget.combinedBytes,
            continuityCpuBytesEstimated: continuityCpuBytes(),
            sharedSurfaceBytes: surfaceBytes,
            uploadsThisFrame,
            maxUploadsPerFrame,
            canonicalKeysUnique: new Set(activeKeys).size === activeKeys.length,
            activeCanonicalKeys: [...activeKeys],
            wantedCanonicalKeys: wanted.map((tile) => tile.key),
            poleStops: poleStopCount,
            withinBudget: withinStreamingBudget(
              {
                generationReady: generationReadyInUse(),
                activePatches: [...tileCache.values()].filter(record => record.entity.enabled).length,
                cachedPatches: tileCache.size,
                cpuBytes: resourceLedger.cpuBytes,
                gpuBytes: resourceLedger.gpuBytes,
              },
              streamingBudget,
            ),
          },
          view: { ...view },
          fps,
          active: activeKeys.length,
          cached: tileCache.size,
          pending: pending.size,
          levels: [
            ...new Set(activeKeys.map((key) => tileCache.get(key)!.tile.level)),
          ],
          coverage: {layerDebug:{previewLayerId:coverageTerrainLayer.id,rootLayerId:coarseTerrainLayer.id,valid:app.scene.layers.getLayerById(coverageTerrainLayer.id)===coverageTerrainLayer && coverageTerrainLayer.id!==pc.LAYERID_DEPTH && coverageTerrainLayer.id!==pc.LAYERID_WORLD,meshes:coverageTerrainLayer.meshInstances.length,culled:coverageTerrainLayer.getCulledInstances(camera.camera!.camera).opaque.length,worldMeshes:app.scene.layers.getLayerById(pc.LAYERID_WORLD)?.meshInstances.length ?? -1,worldCulled:app.scene.layers.getLayerById(pc.LAYERID_WORLD)?.getCulledInstances(camera.camera!.camera).opaque.length ?? -1,cameraLayers:[...camera.camera!.layers],nearClip:camera.camera!.nearClip,farClip:camera.camera!.farClip,cameraPosition:camera.getPosition().toString(),flatRootEnabled:flatRoot.enabled},canonicalKeys:coverageTiles.map(t=>t.key),visibleCanonicalKeys:coverageTiles.filter(t=>tileCache.get(coverageKey(t))?.entity.enabled).map(t=>t.key),complete:!selectionDirty && coverageComplete, durationMs:coverageDurationMs, prepared:coverageTiles.filter(t=>tileCache.has(coverageKey(t))).length, wanted:coverageTiles.length, workerStartupMs, generationWorkers, readyWorkers, busyWorkers: inFlight + residentRunningWorkers(), pixelRatio: app.graphicsDevice.maxPixelRatio, nativePixelRatio: devicePixelRatio, deviceMemoryGB: deviceMemoryGB ?? null, cacheBudgetMB: Math.round(streamingBudget.cacheTrimStartBytes / 1e6), lastGenerationTiming, prefetchedTiles: prefetched, prefetchQueue: prefetchQueue.length, cachedTiles: tileCache.size, cachedGeometryMB: Math.round(cachedGeometryBytes/1e6)},
          simulation: { ...simulation.stats, residentWorkerBusy: residentQueries.busy, residentSnapshotReady: residentViewReady, residentSnapshotTick: residentQueries.current?.tick ?? null },
          settled:
            residentViewReady &&
            !lodTransition &&
            Math.abs(surfaceDetail - (globeCoverageReady() ? localDetailWeight(view.halfHeight) : 1)) < 0.002 &&
            Math.abs(projectionTransition - desiredProjectionTransition) <=
              0.001 &&
            (desiredProjectionTransition <= 0.001 || globeCoverageReady()) &&
            (!globeShown || globeCoverageReady()) &&
            !selectionDirty &&
            pending.size === 0 &&
            activeKeys.length === wanted.length &&
            activeKeys.every((key) => wanted.some((t) => t.key === key)),
          roadRepresentation: roadRepresentationAtScale(scaleValueForHalfHeight(view.halfHeight)),
          roadPresentation: roadVisibleAtScale(scaleValueForHalfHeight(view.halfHeight)) ? "visible" : "hidden",
          settlementPresentation: settlementDetailVisible ? "buildings" : "icons",
          smallDetailsVisible,
          lighting: {displayed:displayedDaylight,target:targetDaylight},
          closeLighting: {enabled: closeLightingVisible, eveningWeight: eveningGlow, addedPointLights: 0,
            night: displayedDaylight?.night ?? false,
            litBuildings: buildingGlowStats.lit, renderedGlowTiles: buildingGlowStats.rendered,
            glowTiles: buildingGlowStats.tiles, litBuildingCodes: buildingGlowStats.codes},
          visibleResidents: visualSummary.visibleActors,
          residentPresentation: {
            logicalResidents: simulation.stats.logicalResidents,
            pooledActors: actors.length,
            ...visualSummary,
            generatedActors: visibleResidentActors.filter(actor => actor.tags.has("generated-npc")).length,
            enabledActors: visualSummary.visibleActors,
            firstActor: visibleResidentActors.length ? {
              position: visibleResidentActors[0].getPosition().toString(),
              scale: visibleResidentActors[0].getLocalScale().toString(),
            } : null,
            physicalHeightsM: visibleResidentActors.map(actor => actor.getLocalScale().y * DEFAULT_CHARACTER_HEIGHT_M * CANONICAL_METRES_PER_SOURCE_UNIT),
            worldHeightsM: visibleResidentActors.map(actor => Math.abs(actor.getRotation().transformVector(new pc.Vec3(0, actor.getLocalScale().y * DEFAULT_CHARACTER_HEIGHT_M, 0)).y) * CANONICAL_METRES_PER_SOURCE_UNIT),
            activeScheduleRecords: simulation.stats.activeScheduleRecords,
            evaluatedCandidates: simulation.stats.query.evaluatedResidents,
          },
          visibleGeometryTriangles: Object.fromEntries(
            ["terrain", "structures", "nature", "streetTrees", "fpsRoadsideTrees", "detail", "closeDetail", "nightGlow", "lampPools"].map(name => [name,
              [...tileCache.values()].filter(record => record.entity.enabled).reduce((sum,record) =>
                sum + (record.entity.children as pc.Entity[]).filter(child => child.name === name && child.enabled)
                  .reduce((count,child) => count + (child.render?.meshInstances ?? []).reduce((n,instance) =>
                    n + (instance.mesh?.primitive[0]?.count ?? 0) / 3,0),0),0),
            ]),
          ),
          visibleMeshes: Object.fromEntries(
            ["terrain", "structures", "nature", "streetTrees", "fpsRoadsideTrees", "detail", "closeDetail", "nightGlow", "lampPools"].map((name) => [
              name,
              [...tileCache.values()].filter(
                (r) =>
                  r.entity.enabled &&
                  r.entity.children.some(
                    (child) => child.name === name && child.enabled,
                  ),
              ).length,
            ]),
          ),
        };
      },
    },
  });
  mountAdvisorPanel();
  const physicsField = document.getElementById("open-prop-field-test") as HTMLButtonElement;
  if(physicsField){
    physicsField.hidden=false;
    async function loadField(){
      physicsField.removeEventListener("click",loadField);
      physicsField.disabled=true;
      try{
        const {mountPropFieldTest}=await import("./prop-field-test.ts");
        mountPropFieldTest(app,physicsField);
        physicsField.disabled=false;
        physicsField.click();
      }catch{
        debugLog.record("physics-unavailable");
        physicsField.disabled=false;
        physicsField.addEventListener("click",loadField);
      }
    }
    physicsField.addEventListener("click",loadField);
    physicsField.addEventListener("prop-field-test-status",event=>{
      const stage=(event as CustomEvent).detail;
      if(stage==="complete")debugLog.record("physics-field-complete");
      else if(stage==="invalid")debugLog.record("physics-field-invalid");
      else if(stage==="error")debugLog.record("physics-unavailable");
    });
  }
  // Compact shell: icon dock, segmented tabs, shortcuts and the help sheet.
  // Every action forwards to the authoritative controls above.
  debugLog.record("controls-ready");
  setupUiShell({
    findNearestResident: () => {
      nearestResidentPending = true;
      lastSimulationRealSecond = -1;
    },
  });
  app.start();
}

/**
 * Human-readable realm name for a settlement, for region-aware answers.
 * Returns the canonical country name, never an invented one.
 */
function countryOf(place: Place | undefined): string {
  if (!place) return "";
  return countries.find((country) => country.id === place.country)?.name ?? "";
}

/**
 * Header chip naming the assigned protagonist (owner request). Clicking it
 * focuses that resident at Hero scale. Camera only: nobody is moved.
 */
/** The Simulation-backed executor for advice the character accepted. */
let adviseExecutor: ((code: string, options?: { allowRoutineBreak?: boolean }) => Promise<{ started: boolean; message: string }>) | undefined;

function mountProtagonistBar() {
  const chip = document.getElementById("protagonist-chip") as HTMLButtonElement | null;
  const name = document.getElementById("protagonist-name");
  let onFocus: (() => boolean) | undefined;
  const update = (resident: { name: string; role: string; settlement: string } | undefined) => {
    if (!chip || !name) return;
    if (!resident) {
      chip.hidden = true;
      chip.removeAttribute("data-name");
      name.textContent = "";
      return;
    }
    chip.hidden = false;
    chip.dataset.name = resident.name;
    name.textContent = resident.name;
    chip.title = `Your protagonist: ${resident.name} — ${resident.role.replace(/-/g, " ")} of ${resident.settlement}. Click to focus in Top-down view.`;
    chip.setAttribute("aria-label", `Focus your protagonist ${resident.name} in Top-down view`);
  };
  if (chip) {
    chip.addEventListener("click", () => {
      if (onFocus && !onFocus()) chip.blur();
    });
  }
  return {
    update,
    updateRelationship: (state: { trust: number } | undefined) => {
      if (!chip || !state) return;
      chip.dataset.trust = String(Math.round(state.trust));
    },
    onFocus: (callback: () => boolean) => { onFocus = callback; },
  };
}

/**
 * Advisor dialogue (WP-S010-007-002). The panel reads a read-only snapshot of the
 * inspected protagonist; every sentence it can produce comes from these facts or
 * is an explicit refusal. Nothing here writes Simulation state.
 */
function mountAdvisorPanel() {
  const root = document.getElementById("advisor-panel");
  if (!root) return;
  /** Nearest real grounded resident actor; deterministic by current distance. */
  const nearestAdvisorResident = () => {
    let best: Resident | undefined, bestDistance = Infinity;
    for (const [actor, resident] of actorResidents) {
      if (!actor.enabled || !resident.grounded) continue;
      const distance = Math.hypot(resident.x - view.x, resident.z - view.z);
      if (distance < bestDistance) { bestDistance = distance; best = resident; }
    }
    return best;
  };
  const knownPlaces = () => villages.concat(cities).map((place) => ({ id: place.id, name: place.name }));
  const knownPeople = () => {
    const seen = new Set<string>(), people: { id: string; name: string }[] = [];
    for (const resident of actorResidents.values()) {
      if (seen.has(resident.code)) continue;
      seen.add(resident.code);
      people.push({ id: resident.code, name: resident.name });
    }
    return people;
  };
  const panel = new AdvisorPanel(root, {
    seed: () => Math.floor(simulation.tick / 24),
    readFacts: () => {
      // The player advises their assigned protagonist. Until one is chosen, fall
      // back to the inspected resident, then the nearest real grounded resident.
      const assigned = getProtagonistCode();
      const resident =
        (assigned ? simulation.residentByCode(assigned) : undefined) ??
        (npcPopupCode() ? simulation.projectedResidentByCode(npcPopupCode()) : undefined) ??
        nearestAdvisorResident();
      if (!resident || !resident.grounded) return undefined;
      const lon = resident.position.lon, second = localSecondOfDay(simulation.tick, lon);
      const place = villages.concat(cities).find((candidate) => candidate.id === resident.settlement);
      // Human-readable anchors only: raw SEED codes must never reach the player.
      const anchors = anchorNames(resident);
      const readableTask = (value: string) => (/^ADVISOR-/.test(value) || value.includes("/") ? "" : value);
  /** Turns a raw activity key into a human phrase the character can say. */
  const readableActivity = (value: string) => {
    const key = value.replace(/[_-]/g, " ").trim();
    const phrases: Record<string, string> = {
      work: "at my work", working: "at my work", travel: "on the road", walking: "on the road",
      home: "at home", rest: "resting", idle: "taking a moment", sleep: "resting",
      eat: "eating", meal: "eating", social: "talking with neighbours", guard: "on guard duty",
      duty: "on guard duty", shop: "at the market", market: "at the market", pray: "at prayer",
      errand: "running an errand", errands: "running errands", craft: "at my craft",
      field: "in the fields", farm: "in the fields", drink: "at the tavern", visit: "visiting",
    };
    return phrases[key] ?? key;
  };
      return {
        name: resident.name,
        role: String(resident.role),
        settlement: anchors.settlement ?? place?.name ?? "the settlement",
        homeName: anchors.home || "my house",
        workName: anchors.work || "my workplace",
        task: readableTask(resident.task ?? "") || readableTask(resident.route ?? "") || "",
        activity: readableActivity(String(resident.activity)),
        activityKey: String(resident.activity),
        indoors: resident.indoors,
        mood: resident.mood.label,
        moodValue: resident.mood.value,
        clockLabel: clockLabel(second),
        daylightPhase: daylightAt(second).phase,
        travelling: resident.travelProgress !== undefined,
        knownPlaces: knownPlaces(),
        knownPeople: knownPeople(),
        // Enrichment for the topic tree: all of it comes from canonical state.
        hour: second / 3600,
        region: countryOf(place),
        placeKind: place?.kind === "city" ? "city" : "village",
        ageGroup: resident.ageGroup,
        guardShift: resident.guardShift,
        personality: resident.traits.personality,
        characterCode: resident.code,
        day: localDayIndex(simulation.tick, lon),
        character: loadCharacter(resident.code, localDayIndex(simulation.tick, lon)),
      };
    },
    onRelationshipChange: (state, outcome) => {
      // Saved immediately by the panel; refresh the header so a trust change is
      // visible outside the conversation panel too.
      bar.updateRelationship?.(state);
    },
    // The character has agreed to weigh the advice. Only the Simulation decides
    // whether the world allows it: it validates legal ground, the site-visit
    // corridor, every road and bridge, and then makes one bounded journey.
    onAdviceAccepted: async (proposal, _facts) => {
      const code = getProtagonistCode();
      if (!code) return { started: false, message: "No protagonist is assigned." };
      if (proposal.intent !== "advice.travel_to_place") {
        return { started: false, message: "The character has no lawful way to act on that yet." };
      }
      const executor = adviseExecutor;
      if (!executor) return { started: false, message: "The simulation is still starting." };
      // Trust already decided the character is willing; only a well-trusted
      // Advisor can pull them away from their work for one excursion.
      const saved = loadCharacter(code, localDayIndex(simulation.tick, 0));
      return executor(code, { allowRoutineBreak: adviceVerdict(saved) === "accept" });
    },
  });
  (window as unknown as { advisorDialogue?: AdvisorPanel }).advisorDialogue = panel;
  // Player-facing protagonist control. `assign` validates against the real world
  // before storing, so an unknown code can never become the advised identity.
  (window as unknown as {
    advisorProtagonist?: {
      current: () => string | undefined;
      assign: (code: string) => boolean;
      clear: () => void;
      focus: () => boolean;
      name: () => string | undefined;
    };
  }).advisorProtagonist = {
    current: () => getProtagonistCode(),
    assign: (code: string) => {
      const resident = simulation.residentByCode(code);
      if (!resident) return false;
      return setProtagonistCode(code, "user");
    },
    clear: () => setProtagonistCode(undefined, "clear"),
    focus: () => focusProtagonist(),
    name: () => {
      const code = getProtagonistCode();
      return code ? simulation.residentByCode(code)?.name : undefined;
    },
  };

  /** Camera-only focus on the assigned protagonist at Hero scale. */
  const focusProtagonist = () => {
    const code = getProtagonistCode();
    if (!code) return false;
    const resident = simulation.residentByCode(code);
    if (!resident) return false;
    // Always centre on the protagonist's current position, grounded/indoors or not.
    const point = residentObservationPoint(resident) ?? residentFocusPoint(resident);
    navigate(point.x, point.z, HERO_HALF_HEIGHT);
    return true;
  };
  (window as unknown as { advisorFocusProtagonist?: () => boolean }).advisorFocusProtagonist = focusProtagonist;

  const bar = mountProtagonistBar();
  const refreshBar = () => {
    const code = getProtagonistCode();
    const resident = code ? simulation.residentByCode(code) : undefined;
    bar.update(resident ? { name: resident.name, role: String(resident.role), settlement: anchorNames(resident).settlement ?? "" } : undefined);
    // Keep the conversation header naming the person being advised.
    panel.setSubject(resident?.name);
    // Restore the saved relationship strip too, so a reload shows the same
    // trust and mood the player left behind.
    panel.refreshRelationship();
    if (resident) bar.updateRelationship?.(loadCharacter(resident.code, localDayIndex(simulation.tick, resident.position.lon)));
  };
  subscribeProtagonist((_code, reason) => {
    refreshBar();
    // An explicit player assignment also shows that resident at Hero scale.
    if (reason === "user") focusProtagonist();
  });
  restoreProtagonist(code => Boolean(simulation.residentByCode(code)));
  refreshBar();
  bar.onFocus(focusProtagonist);
}

function showRendererActions() {
  const actions = document.createElement("div");
  actions.className = "renderer-actions";
  const retry = document.createElement("button");
  retry.textContent = "Retry rendering";
  retry.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete("renderer");
    location.assign(url);
  };
  actions.append(retry);
  $("error").append(actions);
}
start().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
  $("backend").textContent = "3D renderer unavailable";
  $("tile-status").textContent = "Renderer initialization failed";
  showRendererActions();
});
