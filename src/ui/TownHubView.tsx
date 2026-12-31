import { JOB_LABELS_CN } from './jobNames';
import { stageName, savedStageName, monsterName, gearName, cardName, skillName, displayText, caption, regionName, arenaOpponent } from '@core/displayNames';
import { MAP_FILTERS, stageResults, type MapFilter } from './stageBrowser';
import { DecisionDialog, type Decision } from './DecisionDialog';
import {wornAt} from '@core/gearReview';
import {talismanHint,chronicleHint} from '@core/skillEquipmentText';
import {reinforcementText} from '@core/gearBonuses';
import {slotLabel} from './GearPanels';
import {AntonShop} from './AntonShop';
import {EpicCollection} from './EpicCollection';
import {EpicUpgradePanel} from './EpicUpgradePanel';
import {upgradeDestination,type CommitUpgrade} from './gearUpgrade';
import {SkillForms} from './SkillForms';
import { CharacterChoice, ARMOR_LABEL,PLAYABLE_CLASSES } from './CharacterChoice';
import {bindingText,townSkillLoadout} from '@core/townSkillLoadout';
import {formChoices} from '@core/skillForms';
import {DrillMoves,ProfessionTraining} from './ProfessionTraining';
import {SkillTree} from './SkillTree';
import {toggleLockedManualSkill} from './V35ClassHud';
import {playLevel,skillLock} from '@core/skillTraining';
import {BasicMoves} from './BasicMoves';
import {clearMaterials,rewardLines} from '@core/clearMaterials';
import {getBuffSwapSummary,fitsChronicle,canPickStartingJob,pickStartingJob,isClassicT0Job,type PlayableJobId} from '@core/progression';
import { hasAlbertStealEligibility } from '@core/albertSteal';
import { formatVoyageClassTitle, formatVoyageSkillTitle, isVoyage } from '@core/voyages';
import { techniques, toggleTechnique } from '@core/skillOptions';
import {campaignMaps} from '@core/journey';
import {checkpointTitle} from '@core/campaignRoutes';
import {fitsJobWeapon,resolveHellWishes} from '@core/progression';
import {FlipChoices} from './FlipChoices';
import {MenuLayer} from './MenuLayer';
import {useMenuShortcut} from './useMenuShortcut';
import {TownTrail} from './TownTrail';
import { TowerHall } from './TowerHall';
import {previewFlip,type RedeemFlip} from './flipRewards';
import { EquipmentIcon, FoeIcon, StageThumbnail, gearGrades, gearLabel } from './WorldArtUI';
import { EnchantStation } from './EnchantStation';
import { weaponAttack } from '@core/weaponAttack';
import {GearInfoButton} from './GearBook';
import {itemEffect} from './gearPresentation';
import { HarborWorkshop } from './HarborWorkshop';
import { DungeonDropPreview } from './GearSources';
import { canReceiveHellFragments } from '@core/gearSources';
import type { ArenaReplayRecord } from '@core/progression';
import type { ActionSoundEvent } from '@render/actionSounds';
import { artURL, portraitURL } from '@render/worldLooks';
import { SettingsButton, type SettingsSection } from './PlaySettings';
import { MenuIcon } from './MenuIcon';
import { CharacterStatus, TownDirectory, useTownFavorites } from './TownMenus';
import { BAG_TOOLS, TOWN_PAGE_TITLES, TOWN_KEY_ROUTES, TOWN_SECTIONS, TOWN_SHORTCUTS, destinationKey, type BagAction, type Destination } from './townDirectory';
import {
  TOWN_PRIMARY_ENTRIES,
  clearTownNavOnCharacterSwitch,
  createInitialTownNav,
  legacyTabFromRoute,
  popTownNav,
  pushTownNav,
  resolveLegacyTownTab,
  townArrivalRoute,
  type TownArrival,
  type TownNavState,
  type TownVisit,
  type TownNavLocation,
  type TownPrimaryId,
  type TownSubViewId,
} from './townRoutes';
import { WORKSHOP_DISPLAY_NAME } from './surfaceNames';
import {
  AlbertStealPanel,
  BuffSwapAndRunesPanel,
  CharacterStatsStrip,
  EndgameSquadPanel,
  QuickslotsAndCommandsPanel,
  SharedVaultPanel,
  WorkshopUpgradesPanel,
} from './TownSubPanels';
import { battleKey,battleCommand,type Controller } from './gamepad';
import { DEFAULT_PLAY_OPTIONS,type PlayOptions } from '@core/persistence';
import { JourneyPanel } from './JourneyPanel';
import { JourneyBookView } from './JourneyBook';
import { trialGoal } from '@core/journeyBook';
import { trailRewards } from '@core/sideRoutes';
import { accessibleStage } from '@core/journey';
import { bossRoute,campaignPressure } from '@core/campaignRoutes';
import { expeditionFocus, preferredDifficulty } from './expeditionFocus';
import { RouteMap } from './RouteMap';
import { duelPlanFor,planDescription } from '@core/encounterPatterns';
import './adventure.css';
import './expedition.css';
import './town-menus.css';
import './interaction.css';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { SaveState } from './SaveState';
import {
  ALCHEMY_RECIPES, alchemyRecipe, dollEffect, type WorkshopBranch,
  ALL_CAMPAIGN_REGIONS,
  ARENA_LADDER_TIERS,
  DIFFICULTY_PARAMS,
  HELL_RULES,hellEpicChance,hellRange,type HellTier,
  SeededPRNG,
  ARMOR_FIVE_SLOTS, honorGear, honorAvailable,
  attemptJunRefine,
  attemptKiriReinforce,
  buildSampleArenaReplay,
  canAdvanceSlayerJob,
  canCompleteFirstAwakening,
  canCompleteSecondAwakening,
  canCompleteTrueAwakening,
  commitAwakeningAndBuildCeremony,
  completeCurriculumDrill,
  convertArmorMaterialByUid,
  openDanjinPotOnCandidate,
  previewArmorMaterialConversion,
  previewDanjinSlotPool,
  projectCrystalContract,
  purchaseGabrielOfferLine,
  resolveAdventureClubProgress,
  resolveArmorMastery,
  resolveCrystalContractMode,
  computeBattleFervorBonusPct,
  craftAlchemyPotion,
  craftAncientGear,
  COMBAT_TWELVE_SLOTS,EXTENDED_SLOT_LABELS_CN,gearSlot,canClaimAntonPiece,CURRENT_WEAPON_RULES,
  craftChronicleSet,
  craftSupportDoll,
  createAntonRaidSession, squadRoles, squadRoster, squadDrain,
  canStartRaid,
  checkSecondaryWeaponLifecycleGuard,
  equipChronicleSet,
  expRequiredForLevel,
  getAwakeningTitleForJob, getSkillBuildBudgetUsage,
  getRefineIndepBonusPct,
  getRefineTierRule,
  getReinforceAtkBonusPct,
  equipReason,
  previewKiriReinforce,
  inheritEnhancementLossless,
  isAntonZoneOpen,
  loadCurriculum71,
  orderTavernMeal,
  restAtSeriaTavern,
  setTrueAwakeningLink,
  toggleCpTalisman,
  toggleExplorerGarrison,
  upgradeBuffSwapLevel,
  useAntonTacticalOrder, previewAntonOrder,
  resolveArenaReplayPlan,
  verifyArenaReplayDeterminism,
  type AccountSaveState,
  type ActiveRunSnapshot,
  type AlchemyPotionKind,
  type AntonRaidSession,
  type AntonZoneId,
  type ArmorMaterial,
  type AwakeningCeremonyScript,
  type AwakeningCeremonyTier,
  type BladeMasterSeat,
  type BranchCurriculumEntry,
  type ClassId,
  type CrystalContractMode,
  type DungeonDefinition,
  type DungeonDifficulty,
  type ElementType,
  type ExtendedGearSlot,
  type M1CampaignData,
  type GearTemplate,
  type PlayerCampaignProfile,
  type SimulationConfigData,
} from '@core/index';
import { WalkableTownStreet } from './WalkableTownStreet';
import { AwakeningCeremony } from './AwakeningCeremony';
const Inventory=React.lazy(()=>import('./Inventory').then(m=>({default:m.Inventory})));
const Wardrobe=React.lazy(()=>import('./Wardrobe').then(m=>({default:m.Wardrobe})));

const ArenaFilm=React.lazy(()=>import('./ArenaFilm').then(m=>({default:m.ArenaFilm})));

type TownTab =
  | 'journal'
  | 'dungeons'
  | 'anton'
  | 'hell'
  | 'build'
  | 'tower'
  | 'arena'
  | 'curriculum'
  | 'forge'
  | 'workshop'
  | 'bag'
  | 'job'
  | 'account';

interface Props {
  visit: React.RefObject<TownVisit | null>;
  account: AccountSaveState;
  profile: PlayerCampaignProfile;
  coreData: SimulationConfigData;
  m1Data: M1CampaignData;
  antonRaidSession: AntonRaidSession | null;
  onUpdateAntonSession: (next: AntonRaidSession | null) => void;
  activeRunCheckpoint: ActiveRunSnapshot | null;
  saveNotice: string | null;
  onPractice:(dungeon:DungeonDefinition,difficulty:DungeonDifficulty)=>void;
  saveSettings:(options:PlayOptions)=>boolean;
  controller:Controller;
  recentInputs?:import('@core/gearReview').TrialRecording;
  onStartDungeon: (
    dungeon: DungeonDefinition,
    difficulty: DungeonDifficulty,
    hellMode: boolean, hellTier?:HellTier
  ) => void;
  onStartDeathTower: (startFloor: number) => void;
  onStartDespairTower: (startFloor: number) => void;
  onStartIllusionTower: (startFloor: number) => void;
  onStartTrueAwakeningTrial: () => void;
  onStartAntonRaidZone: (zoneId: AntonZoneId) => void;
  onStartArenaMatch: (tier: number, practice?:boolean) => void;
  onOpenLocalDuel?: () => void;
  onResumeCheckpoint: () => void;
  onDiscardCheckpoint: () => void;
  arrival:TownArrival;
  onStartLesson:(job:ClassId)=>void;
  onOpenDojo: () => void;
  onStartBladeMasterSpar?: (master: BladeMasterSeat) => void;
  onLorienPractice: () => void;
  onThunderPractice: () => void;
  onOpenStudio: (classId?: ClassId) => void;
  onLaunchCurriculumDrill: (entry: BranchCurriculumEntry) => void;
  onProfileMutated: (toast?: string, actionSound?: ActionSoundEvent) => void;
  onUpgradeGear: CommitUpgrade;
  onCommitProfile?: (candidate: PlayerCampaignProfile) => { ok: boolean; error?: string };
  onAccountMutated: (toast?: string) => void;
  onClaimDispatchReceipts?: () => void;
  loadCharacterProfile?: (characterId: string) => PlayerCampaignProfile | null;
  onUpgradeWorkshop: (branch:WorkshopBranch,level:number,name:string) => void;
  onSwitchCharacter: (characterId: string) => void;
  onCreateCharacter: (name: string,job:PlayableJobId) => void;
  uniqueVault: boolean;
  setUniqueVault: (enabled:boolean) => void;
  onDepositMissing: (uids:readonly string[]) => Promise<void>;
  onDepositVault: (gearUid: string) => void;
  onWithdrawVault: (gearUid: string) => void;
  onRedeemPending: RedeemFlip;
  onRedeemQueuedReward?: (rewardId: string) => void;
  onOpenLobby?: () => void;
  onStartAlbertChallenge?: () => void;
  onOpenSettings: (section: SettingsSection) => void;
  onReplayVerified?: (recordId: string, statusLabel: string) => void;
}

export const TownHubView: React.FC<Props> = ({
  visit,
  account,
  profile,
  coreData,
  m1Data,
  antonRaidSession,
  onUpdateAntonSession,
  activeRunCheckpoint,
  saveNotice,
  onStartDungeon: startDungeon,
  onPractice,
  saveSettings,
  controller, recentInputs,
  onStartDeathTower: startDeath,
  onStartDespairTower: startDespair,
  onStartIllusionTower: startIllusion,
  onStartTrueAwakeningTrial: startAwakening,
  onStartAntonRaidZone: startRaid,
  onStartArenaMatch: startArena,
  onOpenLocalDuel,
  onResumeCheckpoint,
  onDiscardCheckpoint,
  onOpenDojo,onStartBladeMasterSpar,arrival,onStartLesson,
  onLorienPractice,
  onThunderPractice,
  onOpenStudio,
  onLaunchCurriculumDrill,
  onProfileMutated,
  onCommitProfile,
  onUpgradeGear,
  onAccountMutated,
  onClaimDispatchReceipts,
  loadCharacterProfile,
  onUpgradeWorkshop,
  onSwitchCharacter: _onSwitchCharacter,
  onCreateCharacter: _onCreateCharacter,
  uniqueVault, setUniqueVault, onDepositMissing,
  onDepositVault,
  onWithdrawVault,
  onRedeemPending,
  onRedeemQueuedReward,
  onOpenLobby,
  onStartAlbertChallenge: startAlbert,
  onOpenSettings,
  onReplayVerified,
}) => {
  const [restored] = useState(() => visit.current?.characterId === profile.characterId ? visit.current : null);
  const [navState, setNavState] = useState<TownNavState>(() => restored?.nav ?? createInitialTownNav(townArrivalRoute(arrival)));
  const [decision, ask] = useState<Decision>();
  const [bagRequest,setBagRequest] = useState<{action:BagAction}>();
  const pins=useTownFavorites();
  const [findResidents,setFindResidents]=useState(false);
  const [street,setStreet]=useState(restored?.street);
  const [mapQuery,setMapQuery] = useState(restored?.mapQuery ?? '');
  const [mapFilter,setMapFilter] = useState<MapFilter>(restored?.mapFilter ?? 'near');
  const [menu, setMenu] = useState<'directory' | 'status' | 'reward' | undefined>(()=>!restored && arrival==='reward' && profile.pendingSettlement?'reward':undefined);
  const content = useRef<HTMLDivElement>(null);
  // Keep scroll positions only for locations alive on this character's back stack.
  const scrollPositions = useRef(restored?.scroll ?? new WeakMap<TownNavLocation, number>());
  const current = navState.current;
  // A route can change before the browser delivers its next scroll event.
  const rememberScroll=()=>{
    if(content.current)scrollPositions.current.set(current,content.current.scrollTop);
  };
  React.useLayoutEffect(() => {
    const host = content.current;
    if (!host) return;
    const previous = scrollPositions.current.get(current);
    if (previous !== undefined) {
      host.scrollTop = previous;
      return;
    }
    const target = current.section && host.querySelector<HTMLElement>('[data-town-section="' + current.section + '"]');
    if (target) {
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      host.scrollTop=0;
    } else host.scrollTop = 0;
  }, [current]);
  const awakeningAction=useRef<HTMLButtonElement>(null);
  const prevCharIdRef = useRef(profile.characterId);
  useEffect(() => {
    // A character switch clears the route, a return from a trial keeps it.
    if (prevCharIdRef.current !== profile.characterId) {
      prevCharIdRef.current = profile.characterId;
      setMenu(undefined);
      setNavState(clearTownNavOnCharacterSwitch());
      setDifficulty(preferredDifficulty(profile));
      setGuideTarget(undefined);
      setRegionFilter('all');
      setHell('off');
    }
  }, [profile.characterId]);
  useEffect(() => {
    if(restored || arrival!=='awakening')return;
    const action=awakeningAction.current;
    action?.scrollIntoView({block:'center'});
    if(action && !action.disabled)action.focus({preventScroll:true});
  }, [arrival]);
  const primary: TownPrimaryId = navState.current.primary;
  const sub: TownSubViewId = navState.current.sub;
  const tab: TownTab = legacyTabFromRoute(navState.current);
  const [antonTarget,setAntonTarget]=useState<GearTemplate>();
  const setTab = (next: string,weapon?:GearTemplate) => {
    rememberScroll();
    setAntonTarget(weapon);
    const resolved = resolveLegacyTownTab(next);
    setNavState(prev => pushTownNav(prev, {...resolved,section:weapon && resolved.sub==='anton'?'raidshop':undefined}));
  };
  const jump = (destination: Destination) => {
    rememberScroll();
    setMenu(undefined);
    setBagRequest(undefined);
    if ('stageId' in destination) {
      locateStage(destination.stageId,true);
      return;
    }
    if ('action' in destination) {
      const showBag = (action:BagAction) => () => {
        setFocusGoal(false);
        setBagRequest({action});
        setTab('inventory');
      };
      const commands = {
        plans:showBag('plans'), honors:showBag('honors'), compare:showBag('compare'),
        spares:showBag('spares'), offhand:showBag('offhand'),
        display:()=>onOpenSettings('display'), diagnostics:()=>onOpenSettings('diagnostics'),
        status: () => setMenu('status'), lobby: onOpenLobby, controls: () => onOpenSettings('controls'),
        residents:()=>{setTab('dungeons');setFindResidents(true);},
        settings: () => onOpenSettings('general'), dojo: onOpenDojo, duel: onOpenLocalDuel,
        lorien: onLorienPractice, thunder: onThunderPractice, studio: () => onOpenStudio(),
      };
      commands[destination.action]?.();
      return;
    }
    setFocusGoal(false);
    setEnchantTarget(undefined);
    setAntonTarget(undefined);
    setWorkshopTarget(undefined);
    setReinforceLog(null);
    if(destination.sub==='forge' && destination.section==='refine' && forgeSlot!=='weapon')selectForge('weapon');
    if(destination.sub==='forge' && destination.section==='material') {
      if(destination.gearSlot && ARMOR_FIVE_SLOTS.includes(destination.gearSlot)){
        setMaterialSlot(destination.gearSlot);setMaterialBagUid('');
      }else if(forgeItem?.slot==='armor' && ARMOR_FIVE_SLOTS.includes(forgeSlot)){
        setMaterialSlot(forgeSlot);setMaterialBagUid(forgeUid);
      }else if(!canConvert(equippedArm)) {
        const worn=ARMOR_FIVE_SLOTS.find(s=>canConvert(wornAt(profile,s)));
        setMaterialSlot(worn??'top');setMaterialBagUid(worn?'':materialBagArmor[0]?.uid??'');
      }
    }
    const route = resolveLegacyTownTab(destination.sub);
    setNavState(prev => pushTownNav(prev, { ...route, section:destination.section,
      gearSlot:destination.gearSlot,gearTemplate:destination.gearTemplate,gearUid:destination.gearUid,raidUpgrade:destination.raidUpgrade }));
  };
  const navigateBack = () => {
    rememberScroll();
    setBagRequest(undefined);
    setNavState((prev) => popTownNav(prev, profile.inventory));
  };
  const [regionFilter, setRegionFilter] = useState<string>(restored?.region ?? 'all');
  const [curriculumFilter, setCurriculumFilter] = useState<string>(restored?.drillFilter ?? 'all');
  const [drillQuery,setDrillQuery]=useState(restored?.drillQuery ?? '');
  const [difficulty, setDifficulty] = useState<DungeonDifficulty>(()=>restored?.difficulty ?? preferredDifficulty(profile));
  const [hell,setHell]=useState<'off'|HellTier>('off');
  const hellTier=hell==='blue'?'blue':'crimson';
  const hellModeEnabled=hell!=='off';
  const [reinforceLog, setReinforceLog] = useState<string | null>(null);
  const [replayVerifyLog, setReplayVerifyLog] = useState<{
    recordId: string;
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [demoReplay,setDemoReplay]=useState<ArenaReplayRecord>();
  const records=demoReplay?[demoReplay,...(profile.arenaReplays??[]).filter(rep=>rep.id!==demoReplay.id)]:profile.arenaReplays??[];
  const [watchReplay, setWatchReplay] = useState<ArenaReplayRecord | null>(null);
  const [activeCeremony, setActiveCeremony] = useState<AwakeningCeremonyScript | null>(null);
  const rested=profile.vitality>=profile.maxVitality && profile.reviveCoins>=5 && profile.consumables.remiKiss>=8;
  const shortage=(gold:number,cubes:number)=>[profile.materials.gold<gold && (gold-profile.materials.gold).toLocaleString()+' 金币',
    profile.materials.colorlessCubes<cubes && (cubes-profile.materials.colorlessCubes)+' 无色'].filter(Boolean).join('、');
  const [danjinResult,setDanjinResult]=useState<string>();
  const [danjinSlot, setDanjinSlot] = useState<ExtendedGearSlot>('weapon');
  useMenuShortcut(event=>{
    if(event.repeat || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey
      || watchReplay || activeCeremony
      || document.querySelector('dialog[open],[role=dialog],[role=alertdialog],[data-street-walk=true],.pause-modal,.town-shell[inert]') ||
      content.current?.closest('[inert]'))return;
    if(event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable=true]')){
      if(event.code==='Escape' && !(event.target instanceof HTMLInputElement && event.target.type==='search' && event.target.value)){
        event.preventDefault();
        event.target.blur();
      }
      return;
    }
    const to = TOWN_KEY_ROUTES.get(event.code);
    if (to) {
      event.preventDefault();
      jump({sub:to});
    } else if (event.code === 'KeyP' || event.code === 'Slash') {
      event.preventDefault();
      setMenu(event.code === 'KeyP' ? 'status' : 'directory');
    } else if (event.code === 'Escape') {
      event.preventDefault();
      if (navState.stack.length || sub !== 'dungeons') navigateBack();
      else setMenu('directory');
    }
  });
  const [inheritTargetUid, setInheritTargetUid] = useState<string>('');
  const [forgeRng] = useState(() => new SeededPRNG(Date.now() & 0xfffffff));
  const curriculum71 = loadCurriculum71(coreData);
  const completedDrills = profile.completedCurriculum71 ?? [];
  const claimable=(id:string)=>!completedDrills.includes(id) && !!profile.verifiedCurriculumDrills?.includes(id);
  const query=drillQuery.trim();
  const rewardsReady=curriculum71.branches.filter(b=>claimable(b.id)).length;
  const lessons=sub!=='curriculum'?[]:curriculum71.branches.filter(b=>{
    const job=b.playableClassId;
    if(query && ![b.profession,caption(b.family),b.drillCategory,...coreData.classPacks[job].skills.map(s=>skillName(s))].join(' ').includes(query))return false;
    switch(curriculumFilter){
      case 'all':return true;
      case 'current':return job===profile.jobId;
      case 'unclaimed':return claimable(b.id);
      case 'unfinished':return !completedDrills.includes(b.id) && !claimable(b.id);
      case 'base':return !isVoyage(job);
      case 'voyage':return isVoyage(job);
      default:return b.family===curriculumFilter;
    }
  }).sort((a,b)=>Number(claimable(b.id))-Number(claimable(a.id))||
    Number(b.playableClassId===profile.jobId)-Number(a.playableClassId===profile.jobId));

  const { remainingSp, remainingTp } = getSkillBuildBudgetUsage({
    ...profile, materials:{...profile.materials}, consumables:{...profile.consumables},
  });
  const dispatchReady = account.clubLedger?.pendingDispatchReceipts.filter(r => !r.claimed && r.targetCharacterId === profile.characterId).length ?? 0;
  const expReq = expRequiredForLevel(profile.level);
  const pendingFlip=profile.pendingSettlement?previewFlip(profile,profile.pendingSettlement,m1Data,coreData):null;
  const atCap=profile.level>=85;
  const expPct = atCap?100:Math.min(100, Math.round((profile.exp / expReq) * 100));
  const fervorBonus = computeBattleFervorBonusPct(profile.vitality, profile.maxVitality);
  const jobMeta = JOB_LABELS_CN[profile.jobId];
  const displayTitleMode = account.playOptions?.displayTitleMode ?? 'dual';
  const rawJobLabel = getAwakeningTitleForJob(profile.jobId, profile.awakeningTier ?? 0);
  const jobLabel =
    isVoyage(profile.jobId) && (profile.awakeningTier ?? 0) === 0
      ? formatVoyageClassTitle(profile.jobId, displayTitleMode, rawJobLabel)
      : rawJobLabel;
  const jobReady = canAdvanceSlayerJob(profile);
  const awaken1Ready = canCompleteFirstAwakening(profile);
  const awaken2Ready = canCompleteSecondAwakening(profile);
  const awaken3Ready = canCompleteTrueAwakening(profile);

  const honorsReady=honorGear.filter(g=>honorAvailable(profile,g)).length;
  const equippedWpn = profile.equipped.weapon;
  const storedWeapon = !equippedWpn && account.sharedVault.find(g=>g.slot==='weapon' && !equipReason(profile,g));
  const bagWeapon = !equippedWpn && profile.inventory.find(g=>g.slot==='weapon' && !equipReason(profile,g));
  const [enchantTarget,setEnchantTarget]=useState<{slot:ExtendedGearSlot;uid?:string}>();
  const [materialSlot,setMaterialSlot]=useState<ExtendedGearSlot>('top');
  const [materialBagUid,setMaterialBagUid]=useState('');
  const canConvert=(item?:typeof profile.inventory[number]|null)=>!!item && item.slot==='armor'&&item.levelReq>=70&&(item.rarity==='legendary'||item.rarity==='epic');
  const materialBagArmor=profile.inventory.filter(canConvert);
  const materialMissing=[profile.materials.gold<5000 && (5000-profile.materials.gold).toLocaleString()+' 金币',
    profile.materials.coloredCubes<20 && (20-profile.materials.coloredCubes)+' 有色小晶块'].filter(Boolean).join('、');
  const equippedArm = materialBagUid
    ? materialBagArmor.find(i=>i.uid===materialBagUid) ?? null
    : profile.extendedEquipped?.[materialSlot] ?? (materialSlot==='top'?profile.equipped.armor:null);
  const [forgeSlot,setForgeSlot]=useState<ExtendedGearSlot>(restored?.forgeSlot ?? 'weapon');
  const [forgeUid,setForgeUid]=useState(restored?.forgeUid ?? '');
  const forgeBag=tab==='forge'?profile.inventory.filter(i=>gearSlot(i)===forgeSlot):[];
  const wornForge=wornAt(profile,forgeSlot);
  const forgeItem=forgeUid?forgeBag.find(g=>g.uid===forgeUid):wornForge;
  const selectForge=(slot:ExtendedGearSlot,uid='')=>{
    setForgeSlot(slot);setForgeUid(uid);setReinforceLog(null);setInheritTargetUid('');
  };
  const inheritTargets=[...(wornForge&&forgeUid?[wornForge]:[]),...forgeBag.filter(item=>item.uid!==forgeItem?.uid)];
  const inheritor=inheritTargets.find(item=>item.uid===inheritTargetUid);
  const registeredForSwap=[forgeItem,inheritor].some(item=>item && !checkSecondaryWeaponLifecycleGuard(profile,item.uid,'engrave').allowed);
  const hasEnhancement=!!forgeItem && !!(forgeItem.reinforceLevel || forgeItem.peakReinforceLevel || forgeItem.refineLevel ||
    forgeItem.soulPityPct || forgeItem.refinePityPct || forgeItem.enchantCardId);
  const weaponForge=forgeSlot==='weapon';
  const forgeGain=(level:number)=>weaponForge?'攻击加成 +'+getReinforceAtkBonusPct(level)+'%':reinforcementText(forgeSlot,level);
  const reinforce=tab==='forge' && forgeItem ? previewKiriReinforce(profile.materials,forgeItem) : null;
  const refineRule=weaponForge && forgeItem ? getRefineTierRule(forgeItem.refineLevel??0) : null;
  const attack=tab==='forge' && weaponForge && forgeItem ? weaponAttack(profile,m1Data,forgeItem) : null;
  const nextAttack=attack && forgeItem && reinforce ?
    weaponAttack(profile,m1Data,{...forgeItem,reinforceLevel:reinforce.target}) : null;
  const riftGauge = profile.hellRiftGauge ?? 0;
  const freeRiftReady = riftGauge >= 100;
  const insufficient=hellModeEnabled && !freeRiftReady && profile.materials.hellInvitations<HELL_RULES[hellTier].tickets;
  const {active:wishlist,paused:pausedWish,automatic:autoWish,owned:collected}=resolveHellWishes(profile,m1Data.epicPool);
  const mainOrder=campaignMaps(m1Data);
  const visibleWish = wishlist.map((id)=>m1Data.epicPool.find((g)=>g.id===id))
    .find((g)=>g && canReceiveHellFragments(g,profile.epicFragments?.[g.id] ?? 0));
  const equippedTalismans = profile.equippedTalismans ?? [];
  const deck=townSkillLoadout(profile,coreData,m1Data);
  const currentSkills=deck.selected;
  const slotName=(slot:string)=>battleKey(slot,account.keybindings,controller,CURRENT_WEAPON_RULES);
  const skillKeys=(id:string,slot:string)=>slot==='X'||slot==='Z'?slotName(slot):bindingText(id,deck.layout,slotName);
  const bindingAt=(slot:string)=>{
    const move=currentSkills.find(s=>s.slotKey===slot);
    return move?skillKeys(move.id,slot):slotName(slot);
  };
  const storeLocks=(ids:string[])=>saveSettings({...account.playOptions??DEFAULT_PLAY_OPTIONS,lockedManualSkills:ids});
  const activeMoves=deck.available;
  const activeSkills=new Set(activeMoves.map(s=>s.id));
  const section=current.section;
  const saving = useContext(SaveState);
  const fragments=profile.materials.interdimensionalFragments??0;
  const swapSummary=getBuffSwapSummary(profile);
  const missing=(needed:number,gold:number)=>[fragments<needed && (needed-fragments)+' 碎片',
    profile.materials.gold<gold && (gold-profile.materials.gold).toLocaleString()+' 金币'].filter(Boolean).join('、');
  const swapShortage=missing(swapSummary.fragCost,swapSummary.goldCost);
  const [guideTarget,setGuideTarget]=useState<string | undefined>(restored?.stage);
  React.useLayoutEffect(()=>{
    visit.current={characterId:profile.characterId,nav:navState,scroll:scrollPositions.current,
      region:regionFilter,street,stage:guideTarget,difficulty,drillQuery,drillFilter:curriculumFilter,mapQuery,mapFilter,forgeSlot,forgeUid};
  },[visit,profile.characterId,navState,regionFilter,street,guideTarget,difficulty,drillQuery,curriculumFilter,mapQuery,mapFilter,forgeSlot,forgeUid]);
  const [workshopTarget,setWorkshopTarget]=useState<string>();
  const [focusGoal,setFocusGoal]=useState(false);
  const roster=squadRoster(profile.explorerGarrisonSquad);
  const goalItem=m1Data.gearPool.find(g=>g.id===profile.trackedGearId);
  const promotion = jobReady ? '选择转职方向' : awaken3Ready ? '真觉突破' :
    awaken2Ready ? '第二次觉醒' : awaken1Ready ? '第一次觉醒' : undefined;
  const locateStage=(id:string,guide=false)=>{
    const stage=accessibleStage(m1Data,profile,id);
    if(!stage)return;
    setMapFilter('all');setMapQuery('');setGuideTarget(id);
    setStreet(undefined);
    setRegionFilter(stage.region);
    setTab('dungeons');
    requestAnimationFrame(()=>{
      const host=document.querySelector('.town-content');
      if (guide || stage.id!==id) host?.scrollTo(0,0);
      else document.getElementById('map-'+id)?.scrollIntoView({block:'center'});
    });
  };

  const {focus,ordered,next,last,town}=expeditionFocus(m1Data,profile,guideTarget);
  const returnToStory=()=>{
    setGuideTarget(undefined);setRegionFilter('all');setHell('off');setMapFilter('near');setMapQuery('');setStreet(undefined);
    if(profile.lastExpedition?.replay){
      profile.lastExpedition={...profile.lastExpedition,replay:false};
      onProfileMutated();
    }
    document.querySelector('.town-content')?.scrollTo(0,0);
  };
  const chooseRegion=(region:string)=>{
    setRegionFilter(region);setMapQuery('');setMapFilter(region==='all'?'near':'all');setStreet(undefined);
    const group=ordered.filter(d=>d.region===region);
    const available=group.filter(d=>!d.unlockAfter || profile.clearedDungeons.includes(d.unlockAfter));
    setGuideTarget((available.find(d=>!profile.clearedDungeons.includes(d.id)) ?? available[0] ?? group[0])?.id);
    document.querySelector('.town-content')?.scrollTo(0,0);
  };
  const {stages:filteredDungeons,hidden:hiddenStages} = stageResults(m1Data,ordered,profile.clearedDungeons,regionFilter,mapFilter,mapQuery);
  const gate = activeRunCheckpoint;
  const gateName = gate && <strong>{savedStageName(gate)} · {checkpointTitle(m1Data.dungeonById[gate.dungeonId],gate.currentRoomCoord,gate.weaponRules??8)}</strong>;
  function start(place:string, apply:()=>void) {
    if (saving!=='ready') return;
    if (profile.pendingSettlement) {
      ask({title:'还有一份通关奖励',message:<>请先领取「{savedStageName(profile.pendingSettlement)}」的翻牌奖励，再开始新的正式挑战。独立练习照常开放。</>,
        confirm:'查看待领奖励',apply:()=>setMenu('reward')});
      return;
    }
    if (!gate) { apply();return; }
    ask({title:'替换上次出征的房门？',message:<><p>当前房门　{gateName}</p>
      <p>开始「{place}」会覆盖此房门。已领取的奖励保留，原出征无法再继续。</p></>,
      confirm:'替换并出发', danger:true, apply, alternative:{label:'继续原出征',apply:onResumeCheckpoint}});
  }
  const onStartDungeon: Props['onStartDungeon'] = (stage,rank,abyss,tier) =>
    start(stageName(stage)+' · '+DIFFICULTY_PARAMS[rank].labelCn+(abyss?' · 深渊':''),()=>startDungeon(stage,rank,abyss,tier));
  const onStartDeathTower = (floor:number) => start(caption("暮钟塔第 ")+floor+' 层',()=>startDeath(floor));
  const onStartDespairTower = (floor:number) => start(caption("绝境高塔第 ")+floor+' 层',()=>startDespair(floor));
  const onStartIllusionTower = (floor:number) => start(caption("迷梦塔第 ")+floor+' 层',()=>startIllusion(floor));
  const onStartTrueAwakeningTrial = () => start('真觉心魔试炼',startAwakening);
  const onStartAlbertChallenge = startAlbert && (()=>start(caption("洛奇试炼"),startAlbert));
  const onStartAntonRaidZone = (zone:AntonZoneId) => start('攻坚 · '+m1Data.dungeonById[zone].name,()=>startRaid(zone));
  const onStartArenaMatch = (tier:number,practice=false) => practice ? startArena(tier,true) :
    start('武道馆 '+tier+' 段',()=>startArena(tier));

  function moveTab(event:React.KeyboardEvent<HTMLElement>,vertical=false) {
    const next=event.key===(vertical?'ArrowDown':'ArrowRight');
    if(event.defaultPrevented || (!next && event.key!==(vertical?'ArrowUp':'ArrowLeft')))return;
    const buttons=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const at=buttons.indexOf(event.target as HTMLButtonElement);
    if(at<0)return;
    event.preventDefault();
    const target=buttons[(at+(next?1:-1)+buttons.length)%buttons.length];
    target.focus({preventScroll:true});
    if(event.currentTarget.getAttribute('role')==='tablist')target.click();
  }

  const handleReinforce = () => {
    if (!forgeItem) return;
    const out = attemptKiriReinforce(profile, forgeItem, forgeRng);
    if (!out.executed) {
      setReinforceLog(`⚠ ${out.reason}`);
      return;
    }
    const spent = out.charged.map(row => row.label + ' ' + row.required.toLocaleString('zh-CN')).join(' · ');
    const result = out.succeeded
      ? `★ 强化成功！${gearName(forgeItem)} 升至 +${out.newLevel}${out.wasPityGuaranteed ? '（器魂保底）' : ''} · ${forgeGain(out.newLevel)}`
      : `强化未成功，当前 +${out.newLevel}，器魂累积至 ${out.newSoulPityPct}%`;
    setReinforceLog(result + '。本次消耗 ' + spent);
    onProfileMutated(undefined, { kind: 'reinforce', succeeded: out.succeeded });
  };

  const handleRefine = () => {
    if (!forgeItem) return;
    const out = attemptJunRefine(profile, forgeItem, forgeRng);
    if (!out.executed) {
      setReinforceLog(`⚠ ${out.reason}`);
      return;
    }
    if (out.succeeded) {
      setReinforceLog(
        `🔥 锻造成功！${gearName(forgeItem)} 升至 锻${out.newRefineLevel}${
          out.wasPityGuaranteed ? ' (炉温 100% 保底触发!)' : ''
        } · 独立加成 +${getRefineIndepBonusPct(out.newRefineLevel)}%`
      );
    } else {
      setReinforceLog(
        `锻造未成功（永不降阶）：当前 锻${out.newRefineLevel}，炉温保底累积至 ${out.newRefinePityPct}%`
      );
    }
    onProfileMutated();
  };

  const handleInherit = () => {
    if (!forgeItem || !inheritTargetUid || registeredForSwap) return;
    const target=inheritor;
    if (!target || gearSlot(target)!==forgeSlot) return;
    const res = inheritEnhancementLossless(profile, forgeItem, target);
    if (!res.success) {
      setReinforceLog(`⚠ ${res.reason}`);
      return;
    }
    setReinforceLog(
      `已转移至「${gearName(target)}」· 强化 +${target.reinforceLevel}${weaponForge?' · 锻造 '+(target.refineLevel??0)+' 阶':''}。来源打造已清零。`
    );
    setInheritTargetUid('');
    onProfileMutated();
  };

  return (
    <div className="town-shell">
      {watchReplay && <React.Suspense fallback={<div className="save-blocker">正在读取录像…</div>}>
        <ArenaFilm record={watchReplay} settings={account.playOptions ?? DEFAULT_PLAY_OPTIONS} core={coreData} world={m1Data} close={()=>setWatchReplay(null)}/>
      </React.Suspense>}
      <header className="town-header">
        <button type="button" className="town-brand" onClick={() => setMenu('status')} aria-label="角色状态与材料"
          aria-haspopup="dialog" title={profile.characterName+' · 角色状态与材料 (P)'}>
          <img className="world-town-portrait" src={portraitURL(profile.jobId)} alt=""/>
          <div className="char-badge">
            <strong>Lv.{profile.level} {profile.characterName}</strong>
            <span>{jobLabel} · {ARMOR_LABEL[jobMeta.armorMastery]}精通</span>
            <div className="exp-bar-wrap">
              <div className="exp-bar-fill" style={{width:expPct+'%'}}/>
              <span>{atCap?'EXP MAX · 已满级':'EXP '+profile.exp.toLocaleString()+' / '+expReq.toLocaleString()+' ('+expPct+'%)'}</span>
            </div>
          </div>
          <kbd className="town-menu-key">P</kbd>
        </button>
        <div className="adventure-purse">
          <span className="resource-gold">金币 <b>{profile.materials.gold.toLocaleString()}</b></span>
          <span className="resource-vigor" title={'战意加成 +'+fervorBonus+'%'}>活力 <b>{profile.vitality}/{profile.maxVitality}</b></span>
          <span className="resource-cube">无色 <b>{profile.materials.colorlessCubes.toLocaleString()}</b></span>
          <button type="button" onClick={() => setMenu('status')}>旅程与材料 <MenuIcon name="forward" size={13}/></button>
        </div>
        <div className="town-practice">
          {(navState.stack.length > 0 || sub !== 'dungeons') && (
            <button type="button" className="tide-btn" data-gamepad-back onClick={navigateBack}>
              ← 返回
            </button>
          )}
          {onOpenLobby && (
            <button type="button" className="tide-btn" onClick={onOpenLobby}>
              角色大厅
            </button>
          )}
          <button type="button" className="tide-btn" aria-label={caption("岑岳修炼场 · 71职全系练习")} onClick={onOpenDojo}>{caption("岑岳修炼场")}</button>
          <SettingsButton open={() => onOpenSettings('general')}/>
          <button type="button" className="tide-btn town-menu-open" aria-haspopup="dialog" data-town-menu title="搜索全部功能和关卡，固定常用入口到侧栏"
            onClick={()=>setMenu('directory')} aria-label="功能直达"><MenuIcon name="search" size={15}/> 菜单 <kbd className="town-menu-key">{controller ? controller === 'dual' ? 'Options' : 'Start' : '/'}</kbd></button>
        </div>
      </header>

      {/* Recovery Banners */}
      {(saveNotice ||
        activeRunCheckpoint ||
        profile.pendingSettlement ||
        (profile.pendingRewards && profile.pendingRewards.length > 0)) && (
        <div className="recovery-strip">
          {saveNotice && <span className="notice-text" role="status">{saveNotice}</span>}
          {activeRunCheckpoint && !profile.pendingSettlement && (
            <div className="recovery-action">
              <span>
                上次出征 · <strong>{savedStageName(activeRunCheckpoint)}</strong>　{checkpointTitle(m1Data.dungeonById[activeRunCheckpoint.dungeonId],activeRunCheckpoint.currentRoomCoord,activeRunCheckpoint.weaponRules??8)} · HP {activeRunCheckpoint.playerHp}
              </span>
              <button type="button" className="tide-btn primary" onClick={onResumeCheckpoint}>
                从该房门继续攻略
              </button>
              <button type="button" className="tide-btn" data-danger onClick={()=>ask({
                title:'放弃这次出征？',message:<><p>{gateName}</p>放弃后无法从这个房门继续。已领取的奖励不受影响。</>,
                danger:true,confirm:'放弃出征',cancel:'保留房门',apply:onDiscardCheckpoint})}>
                放弃本次出征
              </button>
              <small>{DIFFICULTY_PARAMS[activeRunCheckpoint.difficulty].labelCn} · {activeRunCheckpoint.assisted?'助航开启':'助航关闭'}　续玩沿用出发时的配置</small>
            </div>
          )}
          {profile.pendingSettlement && (
            <div className="recovery-action">
              <span>
                待领翻牌 · {savedStageName(profile.pendingSettlement)} · {profile.pendingSettlement.styleRank}
                {'　'}{gearLabel(profile.pendingSettlement.freeCardGear)}
                {pendingFlip?.reason && ' · '+pendingFlip.reason}

                {!!profile.pendingSettlement.interdimensionalFragmentsGain && caption(" · 裂隙碎片 +")+profile.pendingSettlement.interdimensionalFragmentsGain}
              </span>
              <button
                type="button"
                className="tide-btn primary"
                onClick={() => setMenu('reward')}
              >
                查看翻牌与领取
              </button>

            </div>
          )}
          {(profile.pendingRewards ?? [])
            .filter((r) => r.kind !== 'boss_clear' && r.status === 'pending')
            .map((r) => (
              <div key={r.rewardId} className="recovery-action">
                <span>
                  ✨ 待领取 · <strong>{r.summary ?? r.rewardId}</strong>
                </span>
                <button
                  type="button"
                  className="tide-btn primary"
                  onClick={() => onRedeemQueuedReward?.(r.rewardId)}
                >
                  领取战利品
                </button>
              </div>
            ))}
        </div>
      )}

      <div className="town-workspace">
        <nav className="town-nav" onKeyDown={event=>moveTab(event,true)} aria-label="主导航">
          {TOWN_PRIMARY_ENTRIES.map((entry) => {
            const count =
              entry.id === 'map'
                ? profile.clearedDungeons.filter(id=>m1Data.dungeonById[id]).length+' / '+m1Data.dungeons.length+' 关'
                : entry.id === 'bag'
                  ? honorsReady
                    ? `可领 ${honorsReady}`
                    : '行囊 '+profile.inventory.length+' 件'
                  : entry.id === 'skills'
                    ? profile.mentorTarget
                      ? profile.worldMilestones.includes('trial_' + profile.mentorTarget)
                        ? '待交付'
                        : '试炼'
                      : remainingSp || remainingTp ? 'SP ' + remainingSp + ' · TP ' + remainingTp : `护石 ${equippedTalismans.length}/3`
                    : entry.id === 'endgame'
                      ? dispatchReady ? '派遣待领 ' + dispatchReady : canClaimAntonPiece(profile)
                        ? '可领'
                        : `武道馆 ${(profile.arenaTier ?? 1)}段`
                      : '强化 · 锻造 · 附魔';
            const isActive = primary === entry.id;
            const key = TOWN_SHORTCUTS[entry.defaultSub];
            return (
              <button
                key={entry.id}
                type="button"
                data-route-primary={entry.id}
                title={entry.details}
                aria-label={`${entry.details} · ${entry.label}`}
                aria-current={isActive ? 'page' : undefined}
                className={'hub-nav-entry ' + (isActive ? 'selected' : '')}
                onClick={() => jump({sub:entry.defaultSub})}
              >
                <img alt="" src={artURL('objects', entry.icon)} />
                <span>{entry.label}</span>
                {key && <kbd aria-hidden>{key}</kbd>}
                {count !== '' && <small>{count}</small>}
              </button>
            );
          })}
          <div className="town-quick">
            <small>常用功能</small>
            <button type="button" onClick={() => jump({sub:'workshop',section:'rest'})}>旅馆休整<small>{caption("甘露 ×")}{profile.consumables.remiKiss}</small></button>
            <button type="button" onClick={() => jump({sub:'squad'})}>冒险团<small>{dispatchReady ? '待领 '+dispatchReady : account.clubLedger?.activeDispatch ? '派遣中' : '派遣'}</small></button>
            <button type="button" onClick={() => jump({sub:'journal'})}>冒险手记<kbd>J</kbd></button>
          </div>
          {pins.favorites.length ? <div className="town-quick town-drills pinned-links">
            <small>我的快捷入口　<button type="button" className="manage-pins" onClick={()=>setMenu('directory')}>编辑</button></small>
            {pins.favorites.map(item=><button type="button" key={destinationKey(item)}
              onClick={()=>jump(item)}>{item.label}<span aria-hidden>★</span></button>)}
          </div> : <div className="town-quick town-drills">
            <small>独立练习 · 不计进度</small>
            <button type="button" onClick={onLorienPractice}>{caption("松灯林首房试武")}<MenuIcon name="forward" size={14}/></button>
            <button type="button" onClick={onThunderPractice}>雷鸣试招<MenuIcon name="forward" size={14}/></button>
            <button type="button" onClick={()=>onOpenStudio()}>帧盒工坊<MenuIcon name="forward" size={14}/></button>
          </div>}
        </nav>
        <div className="town-content" key={primary + ':' + sub} ref={content}
          onScroll={e => scrollPositions.current.set(current, e.currentTarget.scrollTop)}>
          <TownTrail.Provider value={current}>
          {/* B4-17: Sub-view tabs within each of the 5 primary entries */}
          {(() => {
            const activeEntry = TOWN_PRIMARY_ENTRIES.find((e) => e.id === primary)!;
            return (
              <div className="btn-row town-subnav" onKeyDown={moveTab} role="tablist" aria-label={`${activeEntry.label}子分区`}>
                {activeEntry.subViews.map((sv) => (
                  <button
                    key={sv.id}
                    type="button"
                    role="tab"
                    data-route-sub={sv.id}
                    aria-selected={sub === sv.id}
                    className={`tide-btn ${sub === sv.id ? 'active' : ''}`}
                    onClick={() => jump({sub:sv.id})}
                  >
                    {sv.label}
                  </button>
                ))}
              </div>
            );
          })()}
          {TOWN_SECTIONS.some(([,view]) => view===sub) && <nav className="town-anchors" aria-label="页内直达" onKeyDown={moveTab}>
            <button type="button" aria-current={!current.section ? 'location' : undefined} onClick={()=>jump({sub})}>{TOWN_PAGE_TITLES[sub]}</button>
            {TOWN_SECTIONS.filter(([,view]) => view === sub).map(([section,,label]) =>
              <button key={section} data-town-link={section} type="button" aria-current={current.section === section ? 'location' : undefined}
                onClick={() => jump({sub,section})}>{label}</button>)}
            {sub==='inventory' && BAG_TOOLS.map(([action,label]) =>
              <button key={action} onClick={()=>jump({action})}>{label}{action==='honors' && honorsReady>0?' · 可领 '+honorsReady:''}</button>)}
            {sub==='forge' && <button type="button" onClick={()=>jump({sub:'hell',section:'great'})}>史诗升阶 ›</button>}
            {sub==='quickslots' && <button onClick={()=>onOpenSettings('controls')}>键盘与手柄</button>}
          </nav>}
          {navState.notice && (
            <div className="save-warning-inline" role="status">
              {navState.notice}
            </div>
          )}
          {primary === 'bag' && <CharacterStatsStrip profile={profile} m1Data={m1Data} core={coreData}/>}
          {goalItem && tab==='dungeons' && <button type="button" className="goal-ribbon" onClick={()=>{jump({sub:'inventory',section:'sources'});setFocusGoal(true);}}>
            <span>追踪装备</span>{gearName(goalItem)}
            <b>{Object.values(profile.extendedEquipped??{}).some(g=>g?.templateId===goalItem.id)?'已穿戴':
              profile.inventory.some(g=>g.templateId===goalItem.id)?'行囊已有':
              account.sharedVault.some(g=>g.templateId===goalItem.id)?'金库可取':'查看缺口'}　›</b>
          </button>}
          {tab==='journal' && <JourneyBookView profile={profile} world={m1Data} coreData={coreData}
            keybindings={account.keybindings}
            lowFlash={Boolean((account.playOptions ?? DEFAULT_PLAY_OPTIONS).simplifiedEffects)}
            muted={Boolean((account.playOptions ?? DEFAULT_PLAY_OPTIONS).mute)}
            difficulty={difficulty}
            back={()=>setTab('dungeons')} locate={(id,rank)=>{setHell('off');setDifficulty(rank);locateStage(id,false);}}/>}
          {tab==='dungeons' && <div className="town-journey">
            <WalkableTownStreet findResidents={findResidents} onFound={()=>setFindResidents(false)} key={profile.characterId+town} home={street??town} onDistrict={setStreet} profile={profile} onGuideRoute={id=>locateStage(id,true)}
              onSelectTownTab={next=>{
                if(next==='rest'||next==='tavern')jump({sub:'workshop',section:next==='tavern'?'meal':'rest'});
                else if(next==='ancient')jump({sub:'hell',section:'ancient'});
                else if(next==='inherit'||next==='refine')jump({sub:'forge',section:next});
                else if(next==='sources')jump({sub:'inventory',section:'sources'});
                else if(next==='awakening')jump({sub:'job',section:next});
                else setTab(next);
              }} onOpenDojo={onOpenDojo}
              onStartBladeMasterSpar={onStartBladeMasterSpar} onProfileMutated={onProfileMutated}/>
            <JourneyPanel profile={profile} world={m1Data} difficulty={difficulty} focus={focus} insufficient={insufficient}
              hell={hellModeEnabled?HELL_RULES[hellTier].name:''}
              target={guideTarget} checkpoint={activeRunCheckpoint} training={promotion} openBook={()=>setTab('journal')}
              onLaunch={(d,diff,enabled)=>onStartDungeon(d,diff,enabled,hellTier)} onClaim={()=>setMenu('reward')} onTraining={()=>jump({sub:'job',section:jobReady?undefined:'awakening'})}
              onResume={onResumeCheckpoint} onReset={returnToStory}
              onEquip={()=>setTab(profile.level>=65 && (equippedWpn?.levelReq??0)<45 ? 'workshop':'bag')}/>
          </div>}
        {/* Campaign and special expeditions */}
        {tab === 'dungeons' && (
          <div className="dungeon-select-wrap">
            <div className="diff-toolbar" data-tier={hell}>
              <div className="btn-row">
                <select className="tide-select" aria-label="筛选战役地区" value={regionFilter}
                  onChange={e=>chooseRegion(e.target.value)}>
                  <option value="all">全境 · {displayText('region/'+focus.region+'/name',ALL_CAMPAIGN_REGIONS.find(r=>r.id===focus.region)?.labelCn??'')}优先</option>
                  {ALL_CAMPAIGN_REGIONS.map(reg=>
                    <option key={reg.id} value={reg.id}>{displayText('region/'+reg.id+'/name',reg.labelCn)} · {reg.levelRange}</option>)}
                </select>
              </div>
              <div className="rank-steps" role="group" aria-label="出征难度">
                {(['normal', 'expert', 'master', 'king', 'slayer'] as DungeonDifficulty[]).map(
                  (d,i) => (
                    <button
                      key={d}
                      type="button"
                      className={`rank-step ${difficulty === d ? 'active' : ''}`}
                      aria-pressed={difficulty===d}
                      title={stageName(focus)+' · 领主生命 ×'+(DIFFICULTY_PARAMS[d].hpMult*campaignPressure(focus,d,'boss',CURRENT_WEAPON_RULES).hp).toFixed(1)
                        +' · 经验 ×'+DIFFICULTY_PARAMS[d].expMult+' · 金币 ×'+DIFFICULTY_PARAMS[d].lootMult+' · 复活 '+(d==='normal'?'不限':DIFFICULTY_PARAMS[d].reviveLimit+' 次')}
                      onClick={() => {if(d!==difficulty){setDifficulty(d);profile.expeditionDifficulty=d;onProfileMutated();}}}
                    >
                      {DIFFICULTY_PARAMS[d].labelCn} <i aria-hidden="true">{'◆'.repeat(i+1)}</i>
                    </button>
                  )
                )}
              </div>
              <div className="btn-row abyss-selector">
                <select className="tide-select" aria-label="深渊模式" value={hell} onChange={e=>setHell(e.target.value as typeof hell)}>
                  <option value="off">关闭深渊 · {riftGauge}%</option>
                  {(['blue','crimson'] as const).map(t=><option key={t} value={t}>{HELL_RULES[t].name} · {freeRiftReady?'免费':HELL_RULES[t].tickets+'票'}</option>)}
                </select>
                {(['blue','crimson'] as const).map(t=><button key={t} type="button" className={'abyss-stone '+t}
                  title={HELL_RULES[t].name+'深渊 · '+(freeRiftReady?'免费':HELL_RULES[t].tickets+' 张邀请函')+' · 再次点击关闭'}
                  aria-label={HELL_RULES[t].name+'深渊'} aria-pressed={hell===t} onClick={()=>setHell(hell===t?'off':t)}>
                  <i aria-hidden="true"/>{freeRiftReady?'免费':HELL_RULES[t].tickets+'票'}</button>)}
                <button
                  type="button"
                  className={`tide-btn ${profile.assistMode ? 'active' : ''}`}
                  aria-pressed={profile.assistMode}
                  title="助航让受到的伤害降低 35%，延长 0.25 秒预警。只影响新出征，成绩不计入最快纪录"
                  onClick={() => {
                    profile.assistMode = !profile.assistMode;
                    onProfileMutated(
                      profile.assistMode ? '助航已开启 · 受到伤害减少 35%，预警提前 0.25 秒，本局不计最快纪录。' : '助航已关闭 · 新出征按常规规则结算。'
                    );
                  }}
                >
                  助航: {profile.assistMode ? '开' : '关'}
                </button>
              </div>
            </div>

            <div className="departure-info" aria-live="polite">
              <div className="map-filters" role="group" aria-label="关卡筛选">
                <input type="search" className="tide-select" value={mapQuery} aria-label="查找关卡或领主"
                  placeholder="关卡、地区、领主" maxLength={40} onChange={e=>setMapQuery(e.target.value)}
                  onKeyDown={e=>{
                    if(e.nativeEvent.isComposing)return;
                    if(e.key==='Escape'){e.preventDefault();setMapQuery('');e.currentTarget.blur();}
                    if(e.key==='Enter'&&filteredDungeons[0]){e.preventDefault();locateStage(filteredDungeons[0].id,true);e.currentTarget.blur();}
                  }}/>
                {MAP_FILTERS.filter(([id])=>id!=='near' || regionFilter==='all').map(([id,label])=>
                  <button key={id} aria-pressed={mapFilter===id} onClick={()=>setMapFilter(id)}
                    title={id==='near'?'全部可挑战关卡及接下来三关':id==='abyss'?'推荐等级上限达到 45，仍需选择深渊模式':label}>{label}</button>)}
                <small>{filteredDungeons.length} 关</small>
              </div>
              <span>{atCap?'已满级':'经验 ×'+DIFFICULTY_PARAMS[difficulty].expMult}　金币 ×{DIFFICULTY_PARAMS[difficulty].lootMult}　复活 {difficulty==='normal'?'不限':DIFFICULTY_PARAMS[difficulty].reviveLimit+' 次'}</span>
              {last && last.id!==focus.id && <button type="button" className="journey-link" onClick={()=>locateStage(last.id,true)}>上次 · {stageName(last).split(' ')[0]}</button>}
              {((next && next.id!==focus.id) || guideTarget || regionFilter!=='all') && <button type="button" className="journey-link" onClick={returnToStory}>定位主线</button>}
            </div>
            {hellModeEnabled && <p className="trail-note abyss-cost" role="status">
              仅推荐等级上限达 45 的关卡生效。{HELL_RULES[hellTier].name} · {hellTier==='blue'?'守卫':'守卫与四名援军'} ·
              守卫史诗 {Number((hellEpicChance(profile,hellTier)*100).toFixed(3))}%（基础 {(HELL_RULES[hellTier].base*100).toFixed(1)}%，含当前战意） · 当前难度 {hellRange(hellTier,difficulty).join('–')} 碎片
              {profile.level>=85 && ' · 85 级优先掉落满级装备，套装缺件可在深渊图鉴兑换'}
              {freeRiftReady?' · 本次使用满额裂隙':' · 剩余 '+profile.materials.hellInvitations+' 张邀请函'}
              {insufficient && <b>　还差 {HELL_RULES[hellTier].tickets-profile.materials.hellInvitations} 张</b>}
            </p>}
            {(hellModeEnabled||pausedWish) && <div className="departure-info wish-route">
              <strong>{pausedWish?'旧心愿暂停':autoWish?'自动心愿':'我的心愿'}</strong>
              <span>{pausedWish?'确认旧目标或换成当前职业可用的史诗':visibleWish?
                gearLabel(visibleWish)+' · '+(profile.epicFragments?.[visibleWish.id]??0)+'/100 片'+
                  (collected.has(visibleWish.id)?' · 已拥有':'')+
                  (!fitsJobWeapon(profile.jobId,visibleWish)?' · 当前职业不可穿戴':''):'未锁定目标'}</span>
              <button className="journey-link" onClick={()=>jump({sub:'hell',section:'wish'})}>管理心愿</button>
            </div>}
            {!filteredDungeons.length && <div className="no-results">
              <strong>{mapFilter==='new' ? '没有已解锁且尚未首通的关卡' : '没有符合筛选的关卡'}</strong>
              <button type="button" className="tide-btn" onClick={()=>{setMapQuery('');setMapFilter('all');setRegionFilter('all');}}>查看全部关卡</button>
            </div>}
            <div className="dungeon-grid">
              {filteredDungeons.map((d) => {
                const chapterIdx = mainOrder.findIndex((x) => x.id === d.id);
                const side = d.rooms.find(r=>r.side)?.side;
                const unlocked = !d.unlockAfter || profile.clearedDungeons.includes(d.unlockAfter);
                const cleared = profile.clearedDungeons.includes(d.id);
                const rate=DIFFICULTY_PARAMS[difficulty];
                const payout=clearMaterials(d,rate.lootMult,false,CURRENT_WEAPON_RULES);
                const solved=payout.interdimensionalFragmentsGain?clearMaterials(d,rate.lootMult,true,CURRENT_WEAPON_RULES):null;
                const supportsHell = d.recommendedLevel[1] >= 45;
                const launchHell = hellModeEnabled && supportsHell;
                return (
                  <div key={d.id} id={'map-'+d.id} data-selected={focus.id===d.id} className={`dungeon-card ${unlocked ? '' : 'locked'}`}>
                    <StageThumbnail theme={d.theme}/>
                    <span className="stage-sigil" title={monsterName(m1Data.monsterById[d.bossId])}><FoeIcon id={d.bossId} lazy/></span>
                    <RouteMap dungeon={d} />
                    <div className="d-card-top">
                      <span className="d-region">
                        {chapterIdx<0?'外传':'主线 '+(chapterIdx+1)} {regionName(d)} · Lv.{d.recommendedLevel[0]}~{d.recommendedLevel[1]}
                      </span>
                      <span className={`d-status ${cleared ? 'cleared' : ''}`}>
                        {focus.id===d.id && unlocked ? '◆ 当前' : cleared ? '✓ 已通关' : unlocked ? '可挑战' : '未解锁'}
                      </span>
                    </div>
                    <h3 className="d-name" title={stageName(d)}>{stageName(d)}</h3>
                    <div className="stage-objective">
                      <span>{d.endTier==='elite'?'精英关底':d.endTier==='normal'?'守关小队':'领主'} · {monsterName(m1Data.monsterById[d.bossId],true)}</span>
                      {d.rooms.some(r=>r.patrol?.formation==='outpost')&&<small title="清除蓝旗哨站可削减首领初始韧性、延后起手并撤走护卫">⚑ 哨站</small>}
                    </div>
                    <div className="d-meta">
                      <div>直达 {bossRoute(d).length+1} / 全图 {d.rooms.length} 间</div>
                      {!atCap&&<span>{cleared?'重复':'首通'} EXP {Math.round((cleared?d.repeatExp:d.firstClearExp)*rate.expMult).toLocaleString()}</span>}
                      {!atCap && ' · '}<span>金币 {Math.round(d.goldReward*rate.lootMult).toLocaleString()}</span>
                    </div>
                    {side && <div className="trail-note">◇ {side.name}　{trailRewards[side.reward]}</div>}
                    {side && !launchHell && <div className="book-hint">{profile.journey?.trails[d.id]?.sealed ?
                      '✓ 支路委托已盖印' : '支路委托 · '+trialGoal[side.reward]}</div>}
                    {solved && <div className="fragment-note">
                      {caption("裂隙碎片 +")}{payout.interdimensionalFragmentsGain}　完成机关共 +{solved.interdimensionalFragmentsGain}
                      <small>正式出征 · 领取翻牌入账 · 现有 {fragments}</small>
                    </div>}
                    <DungeonDropPreview world={m1Data} dungeon={d} profile={profile} materials={rewardLines(payout)}/>

                    {d.id.startsWith('anton_') && (
                      <div className="weapon-sub" style={{ color: '#ff9e7d', marginTop: 4 }}>
                        {caption("🌋 初烬保底进度：")}{profile.materials.antonSoulFragments ?? 0}/20 红豆（还差{' '}
                        {Math.max(0, 20 - (profile.materials.antonSoulFragments ?? 0))} 片）
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={!unlocked || (launchHell && insufficient)}
                      className={`tide-btn ${unlocked ? 'primary' : ''}`}
                      style={{ width: '100%', marginTop: 8 }}
                      onClick={() => onStartDungeon(d, difficulty, launchHell,hellTier)}
                    >
                      {unlocked && launchHell && insufficient ? '邀请函不足 · '+HELL_RULES[hellTier].name : unlocked
                        ? `出征 ${stageName(d)} (${DIFFICULTY_PARAMS[difficulty].labelCn}${launchHell ? ' · '+HELL_RULES[hellTier].name+'深渊' : ''})`
                        : '需通关 '+((m1Data.dungeonById[d.unlockAfter!] && stageName(m1Data.dungeonById[d.unlockAfter!])) ?? '前置地下城')}
                    </button>
                    {unlocked && <button type="button" className="journey-link boss-drill" onClick={()=>onPractice(d,difficulty)}
                      title="使用当前角色和装备试打首领，不消耗资源，不记录通关">原装练习 · {d.endTier==='elite'?'精英':'首领'}</button>}
                    {!unlocked && <button type="button" className="journey-link" onClick={()=>locateStage(d.id,true)}>查看前置路线</button>}
                  </div>
                );
              })}
            </div>
            {hiddenStages>0 && <button type="button" className="show-all-maps" onClick={()=>setMapFilter('all')}>
              展开其余 {hiddenStages} 关　·　查看完整路线与掉落
            </button>}
          </div>
        )}

        {tab==='hell' && section==='great' && <EpicUpgradePanel profile={profile} core={coreData} world={m1Data} vault={account.sharedVault}
          key={[current.gearTemplate,current.gearUid].join(':')} initialTemplate={current.gearTemplate} initialUid={current.gearUid}
          clubBonus={resolveAdventureClubProgress(account.clubLedger?.adventureClubExp??0).statBonusAllFour}
          visit={jump} upgrade={onUpgradeGear}/>}
        {tab==='hell' && section!=='ancient' && section!=='great' && <div data-town-section={section}>
            <EpicCollection key={[section,current.gearTemplate].join(':')} initial={section==='wish'||section==='sets'?section:undefined}
              visit={jump} initialTemplate={current.gearTemplate}
              onHunt={()=>{jump({sub:'dungeons'});setRegionFilter('all');setMapQuery('');setMapFilter('abyss');}}
              profile={profile} world={m1Data} vault={account.sharedVault} changed={onProfileMutated}
              openAnton={weapon=>setTab('anton',weapon)}/>
        </div>}
        {tab==='hell' && section==='ancient' && (
            <div className="section-card ancient-shop" data-town-section="ancient">
              <div className="section-label">
                <span>{caption("远古与古迹深层 · 传说装备兑换")}</span><span>金币 {profile.materials.gold.toLocaleString()}</span>
              </div>
              <div className="econ-pills" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
                <span>
                  {caption("铸王")} <b>{profile.materials.borodinSeals ?? 0}</b>
                </span>
                <span>
                  {caption("陨晶")} <b>{profile.materials.terraniteOres ?? 0}</b>
                </span>
                <span>
                  {caption("裂喉眼")} <b>{profile.materials.screamingEyes ?? 0}</b>
                </span>
                <span>
                  镇魂石 <b>{profile.materials.trueAncientStones ?? 0}</b>
                </span>
              </div>
              <div className="bag-list">
                {m1Data.ancientRecipes.map((rec) => {
                  const target = m1Data.gearPool.find((g) => g.id === rec.targetGearId);
                  if (!target) return null;
                  const owned = profile.materials[rec.materialType] ?? 0;
                  const canCraft = owned >= rec.materialCost && profile.materials.gold >= rec.goldCost;
                  const source=rec.materialType==='borodinSeals'?'ancient_kings_ruin':rec.materialType==='terraniteOres'?'ancient_vilmark':
                    rec.materialType==='screamingEyes'?'ancient_screaming_cavern':'ta_true_noire_ferra';
                  const lack=[owned<rec.materialCost && caption(rec.materialLabel)+' ×'+(rec.materialCost-owned),
                    rec.goldCost>profile.materials.gold && (rec.goldCost-profile.materials.gold).toLocaleString()+' 金币'].filter(Boolean).join('、');
                  return (
                    <div key={rec.id} className="bag-row">
                      <EquipmentIcon id={target.id}/>
                      <div>
                        <strong data-quality={target.rarity} style={{ fontSize: 12 }}>
                          {gearName(target)}
                        </strong>
                        {' '}<GearInfoButton compact item={target} context="远古兑换"/>
                        <div className="weapon-sub">{itemEffect(target)}</div>
                        <div className="weapon-sub">
                          需要：{caption(rec.materialLabel)} {owned}/{rec.materialCost} · {rec.goldCost.toLocaleString()} 金币
                        </div>
                      </div>
                      {lack && <small className="task-lack">还缺 {lack}</small>}
                      <button type="button" className="tide-btn" onClick={()=>locateStage(source,true)}>前往材料关卡</button>
                      <button
                        type="button"
                        disabled={!canCraft || saving!=='ready'}
                        className={`tide-btn ${canCraft ? 'primary' : ''}`}
                        onClick={() => {
                          ask({title:'兑换「'+gearName(target)+'」？',message:'消耗 '+caption(rec.materialLabel)+' ×'+rec.materialCost+' 和 '+rec.goldCost.toLocaleString()+' 金币。兑换后放入行囊。',confirm:'确认兑换',apply:()=>{
                          const r = craftAncientGear(profile, rec, m1Data.gearPool);
                          onProfileMutated(
                            r.success ? `已兑换「${gearName(target)}」，请在行囊中查看。` : r.reason
                          );
                          }});
                        }}
                      >
                        保底兑换
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
        )}

        {sub === 'build' && !section && (
            <SkillTree key={profile.characterId+'/'+profile.jobId} profile={profile} core={coreData} world={m1Data}
              keys={account.keybindings} pad={controller} changed={onProfileMutated} goMentor={()=>setTab('job')} goAlbert={()=>setTab('albert')} practice={onOpenDojo}
              displayTitleMode={displayTitleMode}
              onLocksChanged={storeLocks}
              lockedManualSkills={account.playOptions?.lockedManualSkills}
              onToggleManualLock={(skillId) => {
                const base = account.playOptions ?? DEFAULT_PLAY_OPTIONS;
                saveSettings({ ...base, lockedManualSkills: toggleLockedManualSkill(base.lockedManualSkills, skillId) });
              }}/>
        )}
        {sub==='build' && section==='basics' && (
            <section className="section-card basic-page" data-town-section="basics" aria-label="基础招式说明">
              <div className="section-label">基础招式 · {isVoyage(profile.jobId) ? formatVoyageClassTitle(profile.jobId, displayTitleMode, jobMeta.base) : jobMeta.base}<span>战斗中可直接点击招式</span></div>
              <BasicMoves job={profile.jobId} skills={activeMoves} level={profile.level} keys={account.keybindings}
                pad={controller} rules={CURRENT_WEAPON_RULES}/>
              <p>按键跟随改键和手柄。职业技能随等级解锁，觉醒招式还需完成对应觉醒。</p>
              <details className="class-moves" open>
                <summary>职业技能与解锁条件 · {currentSkills.length} 招</summary>
                {profile.jobId==='weapon_master' && profile.level>=8 && profile.level<15 && <p>{caption("当前使用基础三步斩，Lv.15 自动升级为百兵剑士三步斩。")}</p>}
                {profile.jobId==='berserker' && profile.level<8 && <p>{caption("当前使用基础剑击，Lv.8 自动切换为双刃狂潮双刀。")}</p>}
                <div className="basic-guide">{currentSkills.map(s=><div key={s.id}>
                  <kbd>{activeSkills.has(s.id)?skillKeys(s.id,s.slotKey):"—"}</kbd><b>{isVoyage(profile.jobId) ? formatVoyageSkillTitle(s, profile.jobId, displayTitleMode) : skillName(s)}</b>
                  <span>Lv.{playLevel(s)} · {activeSkills.has(s.id)?(profile.level<s.unlockLevel?'提前试用':'可使用'):(skillLock(profile,s) || '需先加点或选用')}
                    {s.command.length>1?' · '+battleCommand(s.command,account.keybindings,controller):''}</span>
                </div>)}</div>
              </details>
            </section>
        )}
        {sub==='build' && section==='forms' && <div className="task-panels" data-town-section="forms">
            {profile.jobId!=='slayer_novice' && <SkillForms keyLabel={skillKeys} pack={coreData.classPacks[profile.jobId]}
              selected={profile.selectedTechniques} level={profile.level} choose={id=>{
                profile.selectedTechniques=toggleTechnique(profile.selectedTechniques??[],id);
                onProfileMutated('技能形态已更新');
              }}/>}
            {techniques.some(t=>t.job===profile.jobId) && <section className="section-card">
              <div className="section-label">课题招式</div>
              {techniques.filter(t=>t.job===profile.jobId).map(option=>{
                const active=profile.selectedTechniques?.includes(option.id);
                const locked=profile.level<option.level || (option.level>=50 && !profile.awakeningTier);
                return <div className="bag-row" key={option.id}>
                  <EquipmentIcon id={option.icon}/>
                  <div>{option.title} · {bindingAt(option.slot)}<div className="weapon-sub">{displayText('option/'+option.id+'/reference',option.referenceName)} · Lv.{option.level}{option.level>=50?' · 完成第一次觉醒':''}</div></div>
                  <button className="tide-btn" type="button" disabled={locked && !active} onClick={()=>{
                    profile.selectedTechniques=toggleTechnique(profile.selectedTechniques??[],option.id);
                    onProfileMutated(active?'已恢复原技能':'已装备 '+option.title);
                  }}>{active?'恢复原技':'换上'}</button>
                </div>;
              })}
            </section>}
            {(profile.jobId==='slayer_novice'||!formChoices[profile.jobId]) && !techniques.some(t=>t.job===profile.jobId) &&
              <div className="empty-path"><strong>{jobMeta.base}暂无可替换形态</strong>
                <p>{profile.jobId==='slayer_novice'?'先找导师转职，再选择专精招式的形态。':'可查看护石或符文对现有招式的影响。'}</p>
                {profile.jobId==='slayer_novice'?<button className="tide-btn" onClick={()=>setTab('job')}>前往导师</button>:
                  <button className="tide-btn" onClick={()=>jump({sub:'build',section:'talismans'})}>查看护石</button>}
              </div>}
        </div>}
        {sub==='build' && section==='chronicle' && (
            <div className="section-card chronicle-shop" data-town-section="chronicle">
              <div className="section-label">
                <span>{caption("裂隙勇者 · 九件套")}</span>
                <span>{caption("裂隙碎片")} {fragments}　金币 {profile.materials.gold.toLocaleString()}</span>
              </div>
              <div className="fragment-note">
                <button className="tide-btn" onClick={()=>{
                  setHell('off');const maps=m1Data.dungeons.filter(d=>d.region==='otherverse');
                  const stage=maps.find(d=>!profile.clearedDungeons.includes(d.id))??maps.at(-1)!;
                  locateStage(stage.id);
                }}>{caption("前往裂隙")}</button>
                {caption("正式出征裂隙六境，领取翻牌后入账。解开机关可多领，首领练习不发材料。")}
                <small>勇者套在此切换，整套生效，不占背包装备格。</small>
              </div>
              <div className="bag-list">
                {m1Data.chronicleSets.filter(cs=>fitsChronicle(profile.jobId,cs) || cs.id===profile.activeChronicleSetId).map((cs) => {
                  const owned = profile.ownedChronicleSets?.includes(cs.id) ?? false;
                  const active = profile.activeChronicleSetId === cs.id;
                  const shortage=missing(cs.fragmentCost,cs.goldCost);
                  return (
                    <div key={cs.id} className="bag-row">
                      <div style={{ flex: 1 }}>
                        <strong style={{ color: active ? '#ffd43b' : '#ff6b8b', fontSize: 12 }}>
                            {active ? (cs.lineage===jobMeta.lineage && (!cs.classId || cs.classId===profile.jobId)?'★ [生效中] ':'[已选，其他职业] ') : ''}
                          {displayText('chronicle/'+cs.id+'/name',cs.name)}
                        </strong>
                        <div className="weapon-sub">{chronicleHint(profile,cs,activeMoves)}</div>
                        {!owned && <div className="material-cost">{cs.fragmentCost} 碎片 · {cs.goldCost.toLocaleString()} 金币
                          {shortage && <small>还缺 {shortage}</small>}</div>}
                      </div>
                      {owned ? (
                        <button
                          type="button"
                          className={`tide-btn ${active ? 'primary' : 'active'}`}
                          onClick={() => {
                            equipChronicleSet(profile, active ? null : cs.id);
                            onProfileMutated(active ? caption("已卸下裂隙9件套") : `${caption("已激活裂隙套【")}${displayText('chronicle/'+cs.id+'/name',cs.name)}】！`);
                          }}
                        >
                          {active ? '已激活' : '穿戴9件'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tide-btn" disabled={!!shortage}
                          onClick={() => {
                            const r = craftChronicleSet(profile, cs);
                            onProfileMutated(
                              r.success ? `${caption("★ 成功兑换并穿戴裂隙勇者套【")}${displayText('chronicle/'+cs.id+'/name',cs.name)}】！` : r.reason
                            );
                          }}
                        >
                          兑换并穿戴
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

        )}
        {sub==='build' && section==='swap' && (
            <div className="section-card swap-floor">
              <div className="section-label"><span>永久增益</span><span>{caption("裂隙碎片")} {fragments}　金币 {profile.materials.gold.toLocaleString()}</span></div>
              <div className="bag-row" style={{ marginBottom: 12 }}>
                <div>
                  <strong style={{ color: '#7df9ff', fontSize: 13 }}>
                    永久 {swapSummary.purchasedLevel} 级 · 登记 {swapSummary.registeredCount} 件 · 生效 {swapSummary.effectiveLevel} 级 / +{swapSummary.maxLevel}
                  </strong>
                  <div className="weapon-sub">
                    施放职业增益技能时追加{' '}
                    <b>+{swapSummary.skillAttackBonusPct.toFixed(1)}% 技能攻击力</b>。永久等级和登记件数取较高值，无需在战斗中换装。
                  </div>
                  {swapSummary.canPurchase && swapSummary.registeredCount > swapSummary.purchasedLevel && (
                    <div className="weapon-sub" style={{ color: '#f4d68c' }}>
                      本次只将永久等级提升至 {swapSummary.purchasedLevel + 1} 级，当前伤害不变。
                    </div>
                  )}
                  {swapSummary.canPurchase && <div className="material-cost">
                    {swapSummary.fragCost} 碎片 · {swapSummary.goldCost.toLocaleString()} 金币
                    {swapShortage && <small>还缺 {swapShortage}</small>}
                  </div>}
                </div>
                <button
                  type="button"
                  className="tide-btn primary"
                  disabled={saving !== 'ready' || !swapSummary.canPurchase || !!swapShortage}
                  onClick={() => {
                    if (saving !== 'ready') return;
                    const r = upgradeBuffSwapLevel(profile);
                    onProfileMutated(
                      r.success
                        ? r.effectiveLevel > r.purchasedLevel
                          ? `★ Buff 换装永久保底升级至 Lv.+${r.purchasedLevel}（当前因登记 ${swapSummary.registeredCount} 件生效 Lv.+${r.effectiveLevel} · +${(r.effectiveLevel * 2.5).toFixed(1)}% 技攻）`
                          : `★ Buff 换装永久登记升级至 Lv.+${r.purchasedLevel}（生效 Lv.+${r.effectiveLevel} · +${(r.effectiveLevel * 2.5).toFixed(1)}% 技攻）！`
                        : r.reason
                    );
                  }}
                >
                  {!swapSummary.canPurchase
                    ? '永久已满级'
                    : swapSummary.registeredCount > swapSummary.purchasedLevel
                      ? '升级永久保底'
                      : '升级永久登记'}
                </button>
              </div>

            </div>
        )}
        {sub==='build' && section==='talismans' && (
            <div className="section-card stone-book" data-town-section="talismans">
              <div className="section-label">
                <span>护石　{equippedTalismans.length} / 3</span>
                <span>{equippedTalismans.length>=3?'已装满，卸下一枚即可更换':'同一护石只能装备一枚'}</span>
              </div>
              <div className="bag-list">
                <p className="weapon-sub">专属护石的数值词条优先。共用护石按招式原生位置匹配，改键或移到另一页不改变适用招式。</p>
                {m1Data.cpTalismans.filter(t=>!t.classId || t.classId===profile.jobId || equippedTalismans.includes(t.id)).map((tal) => {
                  const active = equippedTalismans.includes(tal.id);
                  const hint=talismanHint(profile,tal,activeMoves,m1Data);
                  const available=hint.eligible.length>0;
                  return (
                    <div key={tal.id} className="bag-row">
                      <div style={{ flex: 1 }}>
                        <strong style={{ color: active ? '#6df59a' : '#f4d68c', fontSize: 12 }}>
                            [{hint.title}] {displayText('talisman/'+tal.id+'/name',tal.name)}
                        </strong>
                        {hint.details.map(part=><div key={part} className="weapon-sub">{part}</div>)}
                        {active&&!hint.targets.length&&<div className="weapon-sub" style={{color:'#ffbb8f'}}>已镶嵌 · 当前无生效目标</div>}
                      </div>
                      <button
                        type="button"
                        className={`tide-btn ${active ? 'primary' : 'active'}`}
                        aria-pressed={active} disabled={saving!=='ready' || (!active && (!available || equippedTalismans.length>=3))}
                        onClick={() => {
                          const r = toggleCpTalisman(profile, tal.id);
                          onProfileMutated(
                            r.reason ?? (r.equipped ? `已镶嵌 CP 护石【${displayText('talisman/'+tal.id+'/name',tal.name)}】！` : `已卸下【${displayText('talisman/'+tal.id+'/name',tal.name)}】`)
                          );
                        }}
                      >
                        {active ? '卸下' : '镶嵌'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
        )}
        {sub === 'build' && (section==='swap'||section==='runes') && (
          <BuffSwapAndRunesPanel section={section} visit={jump}
            profile={profile}
            keyLabel={slot => battleKey(slot,account.keybindings,controller,CURRENT_WEAPON_RULES)}
            coreData={coreData}
            m1Data={m1Data}
            onProfileMutated={onProfileMutated}
          />
        )}
        {sub === 'albert' && (
          <AlbertStealPanel visit={jump} m1Data={m1Data} account={account} keyLabel={slotName} onLocksChanged={storeLocks}
            profile={profile}
            coreData={coreData}
            onStartAlbertChallenge={() => onStartAlbertChallenge?.()}
            onProfileMutated={onProfileMutated}
          />
        )}
        {sub === 'quickslots' && (
          <QuickslotsAndCommandsPanel commands={section==='commands'} pageKey={slotName('HotbarPage')}
            onLocksChanged={storeLocks}
            account={account}
            profile={profile}
            coreData={coreData}
            m1Data={m1Data}
            onProfileMutated={onProfileMutated}
          />
        )}

        {tab==='tower' && <TowerHall key={section??'death'} profile={profile} world={m1Data} ask={ask} changed={onProfileMutated}
          openBag={()=>jump({sub:'inventory'})} tower={section==='despair'||section==='illusion'?section:'death'}
          start={section==='despair'?onStartDespairTower:section==='illusion'?onStartIllusionTower:onStartDeathTower}/>}

        {/* M4 TAB: ANTON 20-MINUTE DUAL-SQUAD TACTICAL RAID SANDTABLE & SAVIOR SHOP */}
        {sub === 'anton' && !section && (
            <div className="section-card raid-command">
              <div className="section-label">
                <span>{caption("烬背攻坚战 · 20 分钟")}</span>
                <span>已通关 {profile.antonRaidClears ?? 0} 次 · 红豆 {profile.materials.antonSoulFragments??0}</span>
              </div>
              {!antonRaidSession ? (
                <div style={{ fontSize: 12, color: '#dfd4c0', lineHeight: 1.7 }}>
                  <p style={{ marginBottom: 10 }}>
                    {caption("主队按顺序突破五个战区，守备副队自动守护舰炮与震波防线。只有战斗计时，暂停和在城镇整备不消耗时间。")}
                  </p>
                  <ol className="raid-route">
                    {[caption("黑雾涌口"),caption("撑天石柱"),'能量阻截',caption("黑脊火山"),displayText('caption/TownHubView/1da026b99621','烬背之心')].map((label,index)=><li key={label}>
                      <b>{index+1}</b>{label}<small>{['通关两次','通关两次','削弱火山护罩',caption("击败诺焰"),'领取攻坚翻牌'][index]}</small></li>)}
                  </ol>
                  {!canStartRaid(profile) && <div className="raid-requirements">
                    <strong>出击条件</strong><span>{profile.level>=85?'已满级':'当前 Lv.'+profile.level+' · 需 Lv.85'}</span>
                    <button className="tide-btn" onClick={()=>locateStage('ps_grandine',true)}>{profile.clearedDungeons.includes('ps_grandine')?'已通关':'定位'}{caption("赤核发电站")}</button>
                  </div>}
                  <section data-roster={roster.length} className="squad-setup" aria-label="副队战术">
                    <div className="section-label">编入守备副队　{roster.length}/2
                      <small>每场出击预计损失 {squadDrain(65+roster.length*18,roster)}% 稳定度</small>
                    </div>
                    <div>{(Object.keys(squadRoles) as (keyof typeof squadRoles)[]).map(id=>
                      <button type="button" key={id} aria-pressed={roster.includes(id)}
                        disabled={!roster.includes(id)&&roster.length===2}
                        onClick={()=>{
                          const result=toggleExplorerGarrison(profile,id);
                          onProfileMutated(result.reason??(result.assigned?'编入':'撤下')+JOB_LABELS_CN[id].base);
                        }}>
                        <strong>{roster.includes(id)?'✓ ':'＋ '}{JOB_LABELS_CN[id].base}</strong>
                        <span>{squadRoles[id]}</span>
                      </button>)}</div>
                    <small>最多选两人，开战后锁定本场阵容。空缺时可由默认副队守备。</small>
                  </section>
                  <button
                    type="button"
                    className="tide-btn primary"
                    style={{ width: '100%' }}
                    disabled={!canStartRaid(profile) || saving!=='ready'}
                    onClick={() => {
                      const fresh = createAntonRaidSession(profile);
                      onUpdateAntonSession(fresh);
                    }}
                  >
                    {canStartRaid(profile) ? '吹响攻坚号角 · 20 分钟双编队' : caption("需达到 Lv.85 并通关赤核发电站")}
                  </button>
                </div>
              ) : (
                <>
                  <div className="forge-item-box" style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <strong style={{ color: '#ffd43b' }}>
                        阶段：
                        {antonRaidSession.phase === 'phase1_intercept'
                          ? caption("第一阶段 · 阻截烬背巨兽")
                          : antonRaidSession.phase === 'phase2_annihilate'
                            ? caption("第二阶段 · 灭杀烬背巨兽")
                            : antonRaidSession.phase === 'victory'
                              ? '★★★ 攻坚胜利！'
                              : '攻坚超时失败'}
                      </strong>
                      <span style={{ color: '#ff8a34', fontWeight: 700 }}>
                        剩余 {Math.floor(antonRaidSession.remainingSec / 60)}:
                        {String(antonRaidSession.remainingSec % 60).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="weapon-sub" style={{ marginTop: 4 }}>
                      守备副队　{antonRaidSession.garrisonSquadLabel} · 防线稳定度{' '}
                      <b style={{ color: antonRaidSession.garrisonStability > 40 ? '#6df59a' : '#ff6b8b' }}>
                        {antonRaidSession.garrisonStability}%
                      </b>{' '}
                      · 黑雾 {antonRaidSession.smokeClears}/2 · 擎天 {antonRaidSession.legClears}/2 · 火山罩{' '}
                      {antonRaidSession.volcanoBarrierPct}% · 指令 {antonRaidSession.tacticalOrdersRemaining}/3 · 出击技攻 +{antonRaidSession.nextSortieDamageBonusPct}%
                    </div>
                  </div>

                  {!!antonRaidSession.squad?.length && <div className="squad-active">
                    本场副队　{antonRaidSession.squad.map(id=>id==='crusader' && antonRaidSession.rescued?'紧急救援已用':squadRoles[id]).join('　/　')}
                  </div>}
                  {/* 3 Tactical Orders */}
                  <div className="btn-row" style={{ marginBottom: 8 }}>
                    {(['reinforce_garrison','war_cry_buff','cannon_barrage'] as const).map(order=>{
                      const plan = previewAntonOrder(antonRaidSession,order);
                      return <button key={order} type="button" className="tide-btn active" disabled={!!plan.reason}
                        onClick={()=>{
                          const result = useAntonTacticalOrder(antonRaidSession,order);
                          if (result.ok) onProfileMutated(result.message);
                        }}>{plan.name} · {plan.reason || plan.effect}</button>;
                    })}
                    <button
                      type="button"
                      className="tide-btn"
                      data-danger
                      onClick={() => {
                        const reset = () => onUpdateAntonSession(createAntonRaidSession(profile));
                        if (['victory','failed'].includes(antonRaidSession.phase)) reset();
                        else ask({title:caption("重置烬背攻坚？"),danger:true,confirm:'重置本场',cancel:'保留进度',apply:reset,
                          message:'当前阶段、防线、剩余时间及本场房门会重置。已领取的奖励保留。'});
                      }}
                    >
                      重置攻坚
                    </button>
                  </div>

                  {/* 6 Anton Tactical Zones */}
                  <div className="bag-list" style={{ marginBottom: 8 }}>
                    {(
                      [
                        ['anton_black_smoke', caption("黑雾涌口 (吞雾兽吃球300% / 雷铎)")],
                        ['anton_cannon_battleground', caption("舰炮与震波防线 (主队驰援稳线 +45%)")],
                        ['anton_leg_pillar', caption("撑天石柱 (双阵搬僵尸 / 曜瞳紫眼)")],
                        ['anton_energy_block', caption("断流之战 (赫铠撞墙10s破防)")],
                        ['anton_black_volcano', caption("黑脊火山（诺焰身上出现白光时破招）")],
                        ['anton_heart', caption("烬背之心（击破心脏领取翻牌）")],
                      ] as Array<[AntonZoneId, string]>
                    ).map(([zid, title]) => {
                      const check = canStartRaid(profile) ? isAntonZoneOpen(antonRaidSession, zid) :
                        {open:false,reason:caption("需达到 Lv.85 并通关赤核发电站")};
                      return (
                        <div key={zid} className="bag-row">
                          <div>
                            <strong style={{ color: check.open ? '#ffd43b' : '#8a7e70', fontSize: 12 }}>
                              {title}
                            </strong>
                            {!check.open && <div className="weapon-sub">{check.reason}</div>}
                          </div>
                          <button
                            type="button"
                            className={`tide-btn ${check.open ? 'primary' : ''}`}
                            disabled={!check.open}
                            onClick={() => onStartAntonRaidZone(zid)}
                          >
                            {check.open ? '主队出击 →' : '未开启'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {antonRaidSession.flipReward && (
                    <div
                      style={{
                        background: 'rgba(255, 212, 59, 0.14)',
                        border: '1px solid #ffd43b',
                        borderRadius: 4,
                        padding: 8,
                        fontSize: 12,
                        color: '#ffe48a',
                        marginBottom: 8,
                      }}
                    >
                      {antonRaidSession.flipReward.summary}
                    </div>
                  )}

                  <div style={{ maxHeight: 110, overflowY: 'auto', fontSize: 11, color: '#bfb4a2' }}>
                    {antonRaidSession.aiLog.slice(0, 6).map((line, i) => (
                      <div key={i} style={{ marginBottom: 2 }}>
                        {line}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

        )}
        {sub==='anton' && section==='raidshop' && <div data-town-section="raidshop">
            <AntonShop key={[current.raidUpgrade,current.gearUid,antonTarget?.id].join(':')} profile={profile} world={m1Data} vault={account.sharedVault}
              changed={onProfileMutated} target={antonTarget} upgrade={onUpgradeGear} initialUpgrade={current.raidUpgrade} initialUid={current.gearUid}/>
          </div>}
        {sub === 'squad' && (
          <EndgameSquadPanel section={section} visit={jump} assistKey={slotName('assist')} wheelKey={slotName('Wheel')}
            profile={profile}
            account={account}
            m1Data={m1Data}
            antonRaidActive={!!antonRaidSession && !['victory','failed'].includes(antonRaidSession.phase)}
            loadCharacterProfile={loadCharacterProfile}
            onProfileMutated={onProfileMutated}
            onAccountMutated={onAccountMutated}
            onClaimDispatchReceipts={onClaimDispatchReceipts}
          />
        )}

        {/* M4 TAB: FENGZHEN ARENA 10-TIER FAIR PKC LADDER & DETERMINISTIC REPLAY */}
        {tab === 'arena' && !section && (
            <div className="section-card arena-board">
              <div className="section-label">
                <span>{caption("岑岳武道馆 · 公平天梯")}</span>
                <span>
                  当前 {profile.arenaTier ?? 1}段 · 胜场 {profile.arenaWins ?? 0}
                </span>
              </div>
              <div className="arena-brief">
                <div><strong>正式切磋</strong><p>不消耗活力。统一关闭助航，获胜可领赏金并留下录像。</p></div>
                <div><strong>助航练习</strong><p>减伤并延长攻击预告。练习不计胜场、奖励或录像。</p></div>
              </div>
              {onOpenLocalDuel && (
                <div style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="tide-btn active"
                    style={{ width: '100%' }}
                    onClick={onOpenLocalDuel}
                  >
                    同屏双人武道馆 · 开始本地对战
                  </button>
                </div>
              )}
              <div className="arena-ladder">
                {ARENA_LADDER_TIERS.slice().sort((a,b)=>Number(b.tier===(profile.arenaTier??1))-Number(a.tier===(profile.arenaTier??1))).map((tm) => {
                  const unlocked = tm.tier <= (profile.arenaTier ?? 1);
                  return (
                    <div key={tm.tier} className="bag-row" data-current={tm.tier===(profile.arenaTier??1)}>
                      <div>
                        <strong style={{ color: unlocked ? '#ffd43b' : '#8a7e70', fontSize: 12 }}>
                          {tm.tier===(profile.arenaTier??1)?'当前 · ':''}{tm.rankTitle} · {arenaOpponent(tm.tier,tm.opponentName)}
                        </strong>
                        <div className="weapon-sub">
                          {planDescription(duelPlanFor(tm.tier),displayText('arena/tier_'+tm.tier+'/styleDesc',tm.styleDesc))} · 赏金 {tm.rewardGold.toLocaleString()}金 / 绝望印章×{tm.rewardDespairSeals}
                        </div>
                      </div>
                      {unlocked && <button type="button" className="tide-btn arena-assist" onClick={()=>onStartArenaMatch(tm.tier,true)}>助航练习</button>}
                      {unlocked?<button
                        type="button"
                        className="tide-btn primary"
                        onClick={() => onStartArenaMatch(tm.tier)}
                      >
                        登台切磋
                      </button>:<small>需达到 {tm.tier} 段</small>}
                    </div>
                  );
                })}
              </div>
            </div>

        )}
        {tab==='arena' && section==='replay' && (
            <div className="section-card arena-records" data-town-section="replay">
              <div className="section-label">
                <span>武道馆回放</span>
                <span>已存 {(profile.arenaReplays ?? []).length}/5 场</span>
              </div>
              <p className="weapon-sub" style={{ marginBottom: 8 }}>
                正式切磋获胜后保留最近 5 场。观看示范不会覆盖已有录像。双帧率校验可检查 60 Hz 和 144 Hz 下的结果是否一致。
              </p>
              <button
                type="button"
                className="tide-btn active"
                style={{ width: '100%', marginBottom: 8 }}
                onClick={() => {
                  const cid = profile.jobId === 'slayer_novice' ? 'weapon_master' : profile.jobId;
                  const sample = buildSampleArenaReplay(coreData, cid, profile.arenaTier ?? 1, 20261209);
                  setDemoReplay(sample);
                  setReplayVerifyLog(null);
                }}
              >
                {demoReplay?'重新生成连招示范':'生成标准连招示范'}
              </button>
              {!records.length && <div className="empty-path">
                <strong>还没有胜场录像</strong><p>可以先看连招示范，或在天梯赢下一场正式切磋。</p>
                <button className="tide-btn" onClick={()=>setTab('arena')}>前往天梯</button>
              </div>}
              {replayVerifyLog && records.some((r) => r.id === replayVerifyLog.recordId) && (
                <div
                  data-replay-verify-id={replayVerifyLog.recordId}
                  data-replay-verify-tone={replayVerifyLog.tone}
                  style={{
                    background:
                      replayVerifyLog.tone === 'ok'
                        ? 'rgba(109, 245, 154, 0.12)'
                        : replayVerifyLog.tone === 'warn'
                          ? 'rgba(255, 212, 59, 0.14)'
                          : 'rgba(255, 84, 112, 0.14)',
                    border: `1px solid ${
                      replayVerifyLog.tone === 'ok'
                        ? '#6df59a'
                        : replayVerifyLog.tone === 'warn'
                          ? '#ffd43b'
                          : '#ff5470'
                    }`,
                    borderRadius: 4,
                    padding: 6,
                    fontSize: 11,
                    color:
                      replayVerifyLog.tone === 'ok'
                        ? '#a8ffca'
                        : replayVerifyLog.tone === 'warn'
                          ? '#ffe89e'
                          : '#ff9eb0',
                    marginBottom: 8,
                  }}
                >
                  {replayVerifyLog.text}
                </div>
              )}
              <div className="bag-list">
                {records.map((rep) => {
                  const plan = resolveArenaReplayPlan(rep, m1Data, coreData);
                  const modeBadge =
                    plan.mode === 'arena_dungeon'
                      ? '实战录像'
                      : plan.mode === 'dojo_sim'
                        ? '演示录像'
                        : '类型不明';
                  const damageLabel = plan.mode === 'dojo_sim' ? '演示伤害' : '实战伤害';
                  return (
                    <div key={rep.id} className="bag-row">
                      <div>
                        <strong style={{ color: '#7df9ff', fontSize: 12 }}>
                          {rep.tier} 段 · 对阵 {arenaOpponent(rep.tier,rep.opponentName)}　{modeBadge}{rep===demoReplay?' · 临时示范':''}
                        </strong>
                        <div className="weapon-sub">
                          时长 {Array.isArray(rep.inputFrames)?(rep.inputFrames.length/60).toFixed(1):'—'} 秒
                          {typeof rep.liveTotalDamage === 'number' && Number.isFinite(rep.liveTotalDamage)
                            ? ` · ${damageLabel} ${rep.liveTotalDamage.toLocaleString()}`
                            : ''}
                        </div>
                        <details className="replay-technical"><summary>校验信息</summary>
                          种子 {rep.seed} · {rep.inputFrames?.length??0} 帧 · {rep.finalStateHash?'基准哈希 #'+rep.finalStateHash:'无基准哈希'}
                        </details>
                        {!plan.canPlay && plan.playReason && (
                          <div className="weapon-sub" style={{ color: '#ff9eb0' }}>
                            不可观看：{plan.playReason}
                          </div>
                        )}
                        {plan.canPlay && plan.evidenceNotice && (
                          <div className="weapon-sub" style={{ color: '#ffe89e' }}>
                            {plan.evidenceNotice}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="tide-btn primary"
                        onClick={() => {
                          try {
                            const latest = resolveArenaReplayPlan(rep, m1Data, coreData);
                            if (!latest.canPlay) {
                              setWatchReplay(null);
                              setReplayVerifyLog({
                                recordId: rep.id,
                                tone: 'err',
                                text: `✗ 无法观看：${latest.playReason ?? '录像上下文不完整。'}`,
                              });
                              return;
                            }
                            if (latest.evidenceNotice) {
                              setReplayVerifyLog({
                                recordId: rep.id,
                                tone: 'warn',
                                text: `⚠ ${latest.evidenceNotice}`,
                              });
                            } else {
                              setReplayVerifyLog(null);
                            }
                            setWatchReplay(rep);
                          } catch (err) {
                            setWatchReplay(null);
                            setReplayVerifyLog({
                              recordId: rep.id,
                              tone: 'err',
                              text: `✗ 无法观看：${err instanceof Error ? err.message : String(err)}`,
                            });
                          }
                        }}
                      >
                        观看回放
                      </button>
                      <button
                        type="button"
                        className="tide-btn active"
                        onClick={() => {
                          try {
                            const out = verifyArenaReplayDeterminism(coreData, rep, m1Data);
                            if (out.status === 'unverifiable') {
                              const diag = `不可验证（${out.reason ?? '缺少上下文'}）`;
                              onReplayVerified?.(rep.id, diag);
                              setReplayVerifyLog({
                                recordId: rep.id,
                                tone: 'warn',
                                text: `⚠ 不可验证：${out.reason ?? '缺少必需上下文或原局对照依据。'}`,
                              });
                              return;
                            }
                            if (out.status === 'matched') {
                              if (out.mode === 'arena_dungeon') {
                                onReplayVerified?.(
                                  rep.id,
                                  `实战一致 (60/144Hz #${out.hash60Hz} · 伤害 ${out.totalDamage.toLocaleString()})`,
                                );
                                setReplayVerifyLog({
                                  recordId: rep.id,
                                  tone: 'ok',
                                  text: `✓ 实战回放 60Hz/144Hz 与原局完全一致 · 伤害 ${out.totalDamage.toLocaleString()} · 最高 ${out.maxCombo} 连击（详见设置→诊断）`,
                                });
                              } else {
                                onReplayVerified?.(
                                  rep.id,
                                  `演示一致 (60/144Hz #${out.hash60Hz})`,
                                );
                                setReplayVerifyLog({
                                  recordId: rep.id,
                                  tone: 'ok',
                                  text: `✓ 演示录像 60Hz/144Hz 跨刷新率一致（修炼场引擎） · 伤害 ${out.totalDamage.toLocaleString()} · 最高 ${out.maxCombo} 连击`,
                                });
                              }
                              return;
                            }
                            const crossLabel = out.crossHzMatch
                              ? '60Hz/144Hz 重放一致，但与记录不符'
                              : `60Hz #${out.hash60Hz} vs 144Hz #${out.hash144Hz}`;
                            onReplayVerified?.(rep.id, `不匹配 (${crossLabel})`);
                            setReplayVerifyLog({
                              recordId: rep.id,
                              tone: 'err',
                              text: `✗ 回放不匹配（${crossLabel}）：${out.diffs?.join('；') ?? out.reason ?? '结果存在偏差'}`,
                            });
                          } catch (err) {
                            const errMsg = err instanceof Error ? err.message : String(err);
                            onReplayVerified?.(rep.id, `校验异常 (${errMsg})`);
                            setReplayVerifyLog({
                              recordId: rep.id,
                              tone: 'err',
                              text: `✗ 校验异常：${errMsg}`,
                            });
                          }
                        }}
                      >
                        双帧率校验
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
        )}

        {/* TAB 5: Kiri Reinforce + Small Iron Pillar Refine + Armor Material Retexturing + Linus Inherit */}
        {tab === 'forge' && section!=='material' && section!=='enchant' && (
          <div className="task-columns forge-workbench" data-town-section={section}>
            <div className="section-card forge-source-item">
              <div className="section-label">
                <span>{section==='inherit'?'选择转出装备':section==='refine'?'选择锻造武器':caption("塔薇强化台 · 永不碎装")}</span>
                <span>{section?slotLabel(forgeSlot):'保护等级 +10 / +12 / +13'}</span>
              </div>
              <div className="forge-selectors">
                <select disabled={section==='refine'} aria-label="强化部位" className="tide-select" value={forgeSlot} onChange={e=>selectForge(e.target.value as ExtendedGearSlot)}>
                  {COMBAT_TWELVE_SLOTS.map(slot=>{
                    const worn=wornAt(profile,slot);
                    return <option key={slot} value={slot}>{slotLabel(slot)} · {worn?'+'+worn.reinforceLevel:'空位'}{profile.inventory.some(g=>gearSlot(g)===slot)?' · 行囊有装备':''}</option>;
                  })}
                </select>
                <select aria-label="强化目标装备" className="tide-select" value={forgeUid} onChange={e=>selectForge(forgeSlot,e.target.value)}>
                  <option value="">已穿戴 · {wornForge?gearName(wornForge):'空位'}</option>
                  {forgeBag.map((g,i)=><option key={g.uid} value={g.uid}>行囊 {i+1} · +{g.reinforceLevel} {gearName(g)}
                    {g.enchantCardId?' · '+(m1Data.cardById[g.enchantCardId]?cardName(m1Data.cardById[g.enchantCardId]).split(' (')[0]:'已附魔'):''}</option>)}
                </select>
              </div>
              {forgeItem ? (
                <>
                  <div className="forge-item-box">
                    <EquipmentIcon id={forgeItem.templateId} reinforceLevel={forgeItem.reinforceLevel} large/>
                    <strong data-quality={forgeItem.rarity} style={{ fontSize: 15 }}>
                      +{forgeItem.reinforceLevel} {weaponForge && '(锻'+(forgeItem.refineLevel??0)+')'} {gearName(forgeItem)}
                    </strong>
                    {itemEffect(forgeItem)&&<div className="weapon-effect"><b>特效</b>{itemEffect(forgeItem)}</div>}
                    <GearInfoButton item={forgeItem} context="打造原件" compact>查看装备详情 ›</GearInfoButton>
                    {upgradeDestination(forgeItem)&&<button type="button" className="info-quiet"
                      onClick={()=>jump(upgradeDestination(forgeItem)!)}>查看原件升阶 ›</button>}
                    {attack && <div className="forge-attack">
                      <div><span>角色物攻</span><strong>{attack.physAtk}</strong><small>强化 +{attack.physGain}</small></div>
                      <div><span>角色魔攻</span><strong>{attack.magAtk}</strong><small>强化 +{attack.magGain}</small></div>
                      <div><span>角色独立</span><strong>{attack.indepAtk}</strong><small>锻造 +{attack.indepGain}</small></div>
                    </div>}
                    {forgeUid && <div className="weapon-sub">行囊原件 · 穿戴后生效{weaponForge?'，攻击已按换装后计算':''}</div>}
                    {weaponForge ? <div className="weapon-sub">强化 +{getReinforceAtkBonusPct(forgeItem.reinforceLevel)}% 作用于等级基础与武器物魔攻，附魔与其他装备另加。锻造提高独立攻击。</div> :
                    <div className="weapon-sub">当前强化 · {forgeGain(forgeItem.reinforceLevel)}<br/>
                      {forgeItem.slot==='armor'?'防具抵挡拳脚、斩击与突刺。':forgeSlot==='subEquip'||forgeSlot==='magicStone'?'辅助装备与魔法石提高力量、智力。':
                        forgeSlot==='earring'?'耳环提高物攻、魔攻与独立攻击。':'首饰抵挡雷电、冰霜与冲击波。'} 决斗场不计此强化。</div>}
                    {!section && reinforce && <div className="pity-bar-wrap">
                      <div className="pity-bar-fill" style={{ width: `${forgeItem.soulPityPct}%` }} />
                      <span>器魂 {forgeItem.soulPityPct}%　·　历史最高 +{reinforce.peak}</span>
                    </div>}
                  </div>
                  <div className="btn-row forge-follow">
                    <button className="tide-btn" onClick={()=>jump({sub:'inventory'})}>查看行囊</button>
                    <button className="tide-btn" onClick={()=>jump({sub:'inventory',section:'sources',gearTemplate:forgeItem.templateId})}>查装备来源</button>
                    {weaponForge && section!=='refine' && <button className="tide-btn" onClick={()=>jump({sub:'forge',section:'refine'})}>提升独立攻击</button>}
                  </div>
                </>
              ):<div className="empty-path">
                <strong>{forgeUid?'所选装备已不在行囊':'未穿戴'+slotLabel(forgeSlot)}</strong>
                <p>{forgeBag.length?'可从上方选择行囊原件，无需穿戴。':'可去工坊制作，或从共享金库取出。'}</p>
                <div className="btn-row">
                  {forgeBag.length>0 && <button className="tide-btn" onClick={()=>selectForge(forgeSlot,forgeBag[0].uid)}>选择{gearName(forgeBag[0])}</button>}
                  <button className="tide-btn" onClick={()=>setTab('workshop')}>去制作</button>
                  <button className="tide-btn" onClick={()=>jump({sub:'vault'})}>查看金库</button>
                </div>
              </div>}
            </div>
            <div className="section-card forge-operation">
              {!section && <div className="section-label"><span>强化预览</span><span>金币 {profile.materials.gold.toLocaleString()}</span></div>}
              {section==='refine' && <div className="section-label"><span>{caption("阿砧 · 武器锻造")}</span><span>最高 8 阶</span></div>}
              {!forgeItem && <p className="task-note">选择装备后，这里会显示消耗与效果。</p>}
              {forgeItem && !section && (reinforce ? (
                    <section className="forge-attempt" aria-label="本次强化">
                      <div className="forge-target">
                        <strong>+{forgeItem.reinforceLevel} → +{reinforce.target}　{forgeGain(reinforce.target)}</strong>
                        <b>成功率 {Math.round(reinforce.successChance * 100)}%{reinforce.guaranteed && ' · 保底'}</b>
                      </div>
                      {!weaponForge && <div className="forge-preview">成功后　{forgeGain(forgeItem.reinforceLevel)} → <b>{forgeGain(reinforce.target)}</b></div>}
                      {nextAttack && attack && <div className="forge-preview">
                        成功后　物攻 {attack.physAtk} → <b>{nextAttack.physAtk}</b>　魔攻 {attack.magAtk} → <b>{nextAttack.magAtk}</b>
                      </div>}
                      <table className="forge-costs" aria-label="单次强化材料">
                        <thead><tr><th>材料</th><th>持有</th><th>本次消耗</th><th>缺口</th></tr></thead>
                        <tbody>{reinforce.costs.map(row => (
                          <tr key={row.key} className={row.missing ? 'short' : undefined}>
                            <th scope="row">{row.label}</th>
                            <td>{row.owned.toLocaleString('zh-CN')}</td>
                            <td>{row.required.toLocaleString('zh-CN')}</td>
                            <td>{row.missing ? '缺 ' + row.missing.toLocaleString('zh-CN') : '足够'}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                      {reinforce.costs.some(row => row.key === 'bossCatalysts' && row.missing > 0) &&
                        <p className="forge-source">{caption("首领精髓可通过领取赤焰角谷通关奖励或完成物资支路获得。")}</p>}
                      <p className="forge-risk">
                        {reinforce.guaranteed
                          ? reinforce.target > forgeItem.reinforceLevel + 1
                            ? `满器魂直接突破至 +${reinforce.target}，按当前 +${forgeItem.reinforceLevel} 档收费。`
                            : '本次器魂保底，必定成功，突破后器魂归零。'
                          : reinforce.successChance === 1 ? '本次必定成功。'
                          : `失败也扣材料，${reinforce.failureLevel === forgeItem.reinforceLevel ? '保留' : '退至'} +${reinforce.failureLevel}，器魂升至 ${reinforce.failurePity}%。`}
                      </p>
                      <button type="button" className="tide-btn primary" onClick={handleReinforce} disabled={!reinforce.canPay || saving!=='ready'}>
                        {reinforce.canPay ? caption("执行塔薇器魂强化") : '材料不足，无法强化'} (+{forgeItem.reinforceLevel} → +{reinforce.target})
                      </button>
                    </section>
                  ) : (
                    <div style={{ color: '#ffd43b', marginTop: 8 }}>★ 已达最高强化上限 +15！</div>
                  ))}
              {section==='refine' && forgeItem && weaponForge && <div className="forge-attempt">
                {refineRule ? <>
                  <div className="forge-target">
                    <strong>锻造 {forgeItem.refineLevel??0} 阶 → {refineRule.nextLevel} 阶</strong>
                    <b>{(forgeItem.refinePityPct??0)>=100?'炉温已满 · 必定成功':'成功率 '+Math.round(refineRule.baseSuccessChance*100)+'%'}</b>
                  </div>
                  <div className="forge-preview">独立攻击加成　+{getRefineIndepBonusPct(forgeItem.refineLevel??0)}% → <b>+{refineRule.indepBonusPct}%</b></div>
                  <p className="task-note">失败不降阶，仍消耗材料。炉温达到 100% 后下次必定成功，成功后清空炉温。</p>
                  <div className="pity-bar-wrap">
                    <div className="pity-bar-fill" style={{width:(forgeItem.refinePityPct??0)+'%'}}/>
                    <span>炉温 {forgeItem.refinePityPct??0}%　·　失败增加 {refineRule.pityGainOnFail}%</span>
                  </div>
                  <p className="task-note">强烈的气息　持有 {profile.materials.powerfulEnergies??0} · 需要 {refineRule.energyCost}</p>
                  <button type="button" className="tide-btn primary" disabled={saving!=='ready'||(profile.materials.powerfulEnergies??0)<refineRule.energyCost}
                    onClick={handleRefine}>{(profile.materials.powerfulEnergies??0)<refineRule.energyCost?
                      '还缺 '+(refineRule.energyCost-(profile.materials.powerfulEnergies??0))+' 份强烈的气息':caption("执行阿砧锻造 · 消耗 ")+refineRule.energyCost+' 份气息'}</button>
                </>:<p className="task-gain">已达锻造上限 8 阶。</p>}
              </div>}
              {section==='inherit' && <>
                <div className="section-label"><span>选择接收装备</span><span>费用 1,500 金币</span></div>
                <p className="task-note">铭刻后，来源的强化、锻造、保底和附魔清零。接收装备保留较高的数值，来源有附魔时会覆盖接收装备的卡片。</p>
                <select className="tide-select" aria-label="同部位铭刻目标" value={inheritor?.uid??''}
                  onChange={e=>{setInheritTargetUid(e.target.value);setReinforceLog(null);}}>
                  <option value="">选择同部位的接收装备…</option>
                  {inheritTargets.map((i,index)=><option key={i.uid} value={i.uid}>
                    {i===wornForge?'穿戴':'行囊 '+(index+1)} · +{i.reinforceLevel} {gearName(i)} (Lv.{i.levelReq}){i.enchantCardId?' · 已附魔':''}
                  </option>)}
                </select>
                {inheritor && forgeItem && <div className="forge-preview">
                  <strong>{gearName(inheritor)}</strong>
                  <p>强化 +{inheritor.reinforceLevel} → +{Math.max(inheritor.reinforceLevel,forgeItem.reinforceLevel)}
                    {weaponForge && '　锻造 '+(inheritor.refineLevel??0)+' → '+Math.max(inheritor.refineLevel??0,forgeItem.refineLevel??0)+' 阶'}</p>
                  {forgeItem.enchantCardId && <p>附魔 {inheritor.enchantCardId?cardName(m1Data.cardById[inheritor.enchantCardId]):'无'} → {cardName(m1Data.cardById[forgeItem.enchantCardId])}</p>}
                </div>}
                {registeredForSwap && <p className="task-lack">已登记的副武器无法参与铭刻。
                  <button className="tide-btn" onClick={()=>jump({action:'offhand'})}>前往解除登记</button>
                </p>}
                <p className="task-note">{!inheritTargets.length?'暂无同部位的第二件装备。':!hasEnhancement?'来源没有可转移的打造。':
                  profile.materials.gold<1500?'还缺 '+(1500-profile.materials.gold)+' 金币。':'持有 '+profile.materials.gold.toLocaleString()+' 金币'}</p>
                <button type="button" disabled={registeredForSwap||!inheritor||!forgeItem||!hasEnhancement||saving!=='ready'||profile.materials.gold<1500} className="tide-btn primary"
                  onClick={()=>forgeItem && inheritor && ask({title:'将打造转移至「'+gearName(inheritor)+'」？',confirm:'确认铭刻',danger:true,
                    message:'消耗 1,500 金币。「'+gearName(forgeItem)+'」的强化、锻造、保底和附魔将全部清零。'+
                      (inheritor.enchantCardId && forgeItem.enchantCardId?'接收装备原有附魔会被覆盖，卡片不返还。':''),
                    apply:handleInherit})}>铭刻转移</button>
              </>}
              {reinforceLog && <div className="forge-log" role="status">{reinforceLog}</div>}
            </div>
          </div>
        )}
        {tab==='forge' && section==='material' && (
            <div className="section-card" data-town-section="material">
              <div className="section-label">
                <span>{caption("老杰夫与柯伦 · 防具材质转换")}</span>
                <span>本命甲: {ARMOR_LABEL[jobMeta.armorMastery]}</span>
              </div>
              {(() => {
                const masteryNow = resolveArmorMastery({ jobId: profile.jobId, mode: 'campaign', profile });
                return (
                  <div style={{ fontSize: 12, marginBottom: 8, color: '#cfc4b4' }}>
                    本命甲 <b>{masteryNow.matchingCount}/5</b> · 精通效果 <b>{Math.round(masteryNow.effectiveK*1000)/10}%</b>{masteryNow.resonanceActive ? ' · 五件共鸣' : ''} · 单次消耗 5,000 金币 + 20 有色小晶块
                  </div>
                );
              })()}
              <p className="task-note">需要 Lv.70 及以上的传说或史诗防具。保留强化、附魔和套装效果。
                {materialMissing && '还缺 '+materialMissing+'。'}</p>
              <select
                className="tide-select material-slot"
                aria-label="转换防具原件"
                value={materialBagUid ? `bag:${materialBagUid}` : `worn:${materialSlot}`}
                onChange={(e) => {
                  setReinforceLog(null);
                  const v = e.target.value;
                  if (v.startsWith('bag:')) {
                    setMaterialBagUid(v.slice(4));
                  } else {
                    setMaterialBagUid('');
                    setMaterialSlot(v.slice(5) as ExtendedGearSlot);
                  }
                }}
              >
                {ARMOR_FIVE_SLOTS.map((s) => {
                  const piece = profile.extendedEquipped?.[s] ?? (s === 'top' ? profile.equipped.armor : null);
                  return (
                    <option key={`worn:${s}`} value={`worn:${s}`}>
                      已穿戴 · {EXTENDED_SLOT_LABELS_CN[s].split(' ')[0]} · {piece ? `+${piece.reinforceLevel} ${gearName(piece)} (${piece.armorMaterial ? ARMOR_LABEL[piece.armorMaterial] : '通用'} · Lv.${piece.levelReq})` : '未穿戴'}
                    </option>
                  );
                })}
                {materialBagArmor.map((item, idx) => (
                  <option key={`bag:${item.uid}`} value={`bag:${item.uid}`}>
                    行囊 #{idx + 1} · {EXTENDED_SLOT_LABELS_CN[gearSlot(item)].split(' ')[0]} · +{item.reinforceLevel} {gearName(item)} ({item.armorMaterial ? ARMOR_LABEL[item.armorMaterial] : '通用'} · Lv.{item.levelReq})
                  </option>
                ))}
              </select>
              {equippedArm ? (
                <div style={{ marginBottom: 12, fontSize: 12 }}>
                  <div>
                    当前选中防具：<strong data-quality={equippedArm.rarity}>{gearName(equippedArm)}</strong>{' '}
                    (当前材质 <b>{equippedArm.armorMaterial ? ARMOR_LABEL[equippedArm.armorMaterial] : '通用'}</b> · Lv.{equippedArm.levelReq}{equippedArm.reinforceLevel ? ` · +${equippedArm.reinforceLevel}` : ''})
                  </div>
                  {!canConvert(equippedArm) && <p className="task-note">此件的等级或品级不符合要求。请改选其他装备。</p>}
                  <div className="btn-row" style={{ marginTop: 6 }}>
                    {(['cloth', 'leather', 'light', 'heavy', 'plate'] as ArmorMaterial[]).map((mat) => {
                      const prev = previewArmorMaterialConversion(profile, equippedArm, mat, 'campaign');
                      return (
                        <button
                          key={mat}
                          type="button"
                          disabled={saving!=='ready'||!canConvert(equippedArm)||!!materialMissing||equippedArm.armorMaterial === mat}
                          className={`tide-btn ${equippedArm.armorMaterial === mat ? 'active' : ''}`}
                          title={
                            prev.isWorn
                              ? `转换后精通效果 ${Math.round(prev.before.effectiveK*1000)/10}% → ${Math.round(prev.after.effectiveK*1000)/10}%，套装件数不变`
                              : '转换行囊原件材质，穿戴后计入精通效果与套装件数'
                          }
                          onClick={() => ask({title:'转为'+ARMOR_LABEL[mat]+'？',confirm:'确认转甲',
                            message:'将「'+gearName(equippedArm)+'」从'+(equippedArm.armorMaterial?ARMOR_LABEL[equippedArm.armorMaterial]:'通用')+
                              '改为'+ARMOR_LABEL[mat]+'，花费 5,000 金币和 20 有色小晶块。再次转换需要重新付费。',apply:()=>{
                            const r = convertArmorMaterialByUid(profile, equippedArm.uid, mat, onCommitProfile);
                            setReinforceLog(
                              r.success
                                ? `★ 护甲材质转换成功：【${gearName(equippedArm)}】转为【${ARMOR_LABEL[mat]}】${
                                    mat === jobMeta.armorMastery ? '（已转换为本命甲）' : ''
                                  } · 精通效果 ${Math.round(prev.before.effectiveK*1000)/10}% → ${Math.round(prev.after.effectiveK*1000)/10}% (套装件数不变)`
                                : `⚠ ${r.reason}`
                            );
                            if (r.success) onProfileMutated();
                          }})}
                        >
                          转{ARMOR_LABEL[mat]}
                          {prev.isWorn && equippedArm.armorMaterial !== mat
                            ? ` · 精通 ${Math.round(prev.after.effectiveK*1000)/10}%`
                            : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#9f9282', marginBottom: 10 }}>当前部位未穿戴防具，可从下拉选择其他部位或行囊内 Lv.70+ 传说/史诗防具</div>
              )}

              {reinforceLog && <div className="forge-log" role="status">{reinforceLog}</div>}
              <button className="tide-btn" onClick={()=>jump({sub:'inventory',section:'sources'})}>查找防具来源</button>
            </div>
        )}
        {tab==='forge' && section==='enchant' && (
            <div className="section-card">
              <EnchantStation key={forgeSlot+':'+forgeUid} slot={forgeSlot} uid={forgeUid} onSelect={selectForge} locate={id=>locateStage(id,true)}
                focus={!!enchantTarget && forgeSlot===enchantTarget.slot && forgeUid===(enchantTarget.uid??'')} profile={profile} world={m1Data} level={account.workshopLevels.enchanter} changed={onProfileMutated}/>
            </div>
        )}

        {/* TAB 6: Account-Shared 4-Profession Workshops (Alchemy, Animator Dolls) + Seria Tavern */}
        {tab === 'workshop' && !section &&
            <HarborWorkshop openBag={()=>jump({sub:'inventory'})} key={profile.characterId} target={workshopTarget} profile={profile} catalog={coreData.weapons} onOrder={onProfileMutated} />}
        {tab==='workshop' && section==='alchemy' && (
            <div className="section-card workshop-task" data-town-section="alchemy">
              <div className="section-label">
                <span>炼金术台 Lv.{account.workshopLevels.alchemist}</span>
                <span>金币 {profile.materials.gold.toLocaleString()}　无色 {profile.materials.colorlessCubes}</span>
              </div>
              <div className="bag-list" style={{ marginBottom: 12 }}>
                {(Object.keys(ALCHEMY_RECIPES) as AlchemyPotionKind[]).map((kind) => {
                  const rec = alchemyRecipe(kind,account.workshopLevels);
                  const owned = profile.consumables[kind] ?? 0;
                  const lack=shortage(rec.goldCost,rec.cubeCost);
                  return (
                    <div key={kind} className="bag-row">
                      <div>
                        <strong style={{ color: '#7df9ff', fontSize: 12 }}>
                          {caption(rec.name)} (持有 {owned})
                        </strong>
                        <div className="weapon-sub">{rec.desc}</div>
                        {lack && <small className="task-lack">还缺 {lack}</small>}
                      </div>
                      <button
                        type="button"
                        className="tide-btn active"
                        disabled={!!lack || saving!=='ready'}
                        onClick={() => {
                          const r = craftAlchemyPotion(profile, kind);
                          onProfileMutated(r.success ? `获得 ${caption(rec.name)} ×${rec.batch}` : r.reason);
                        }}
                      >
                        制作 ×{rec.batch} · {rec.goldCost}金+{rec.cubeCost}无色
                      </button>
                    </div>
                  );
                })}
              </div>

              <button className="tide-btn" onClick={()=>jump({sub:'workshop',section:'upgrade'})}>升级炼金术台</button>
            </div>
        )}
        {tab==='workshop' && section==='dolls' && (
            <div className="section-card workshop-task" data-town-section="dolls">
              <div className="section-label">
                <span>控偶契约堂 Lv.{account.workshopLevels.animator} · 战斗中按 {slotName('doll')} 召唤</span>
                <span>金币 {profile.materials.gold.toLocaleString()}　无色 {profile.materials.colorlessCubes}</span>
              </div>
              <div className="bag-list">
                {m1Data.supportDolls.map((doll) => {
                  const effect = dollEffect(doll,profile.level,account.workshopLevels.animator);
                  const cnt = profile.ownedDolls?.[doll.id] ?? 0;
                  const equipped = profile.activeSupportDollId === doll.id;
                  const lack=shortage(doll.craftGold,doll.craftCubes);
                  return (
                    <div key={doll.id} className="bag-row">
                      <div>
                        <strong style={{ color: equipped ? '#ffd43b' : '#f4d68c', fontSize: 12 }}>
                          {equipped ? '出战中 · ' : ''}
                          {caption(doll.name)} (持有 {cnt})
                        </strong>
                        <div className="weapon-sub">{effect.description}</div>
                        <div className="weapon-sub">制作两份需 {doll.craftGold.toLocaleString()} 金 · {doll.craftCubes} 无色</div>
                        {lack && <small className="task-lack">还缺 {lack}</small>}
                      </div>
                      <div className="btn-row">
                        <button
                          type="button"
                          className={`tide-btn ${equipped ? 'primary' : ''}`}
                          disabled={equipped || !cnt || saving!=='ready'}
                          onClick={() => {
                            profile.activeSupportDollId = doll.id;
                            onProfileMutated(`已选用「${caption(doll.name)}」，战斗中按 ${slotName('doll')} 召唤`);
                          }}
                        >
                          {!cnt?'需先制作':equipped ? '已设出战' : '设出战'}
                        </button>
                        <button
                          type="button"
                          className="tide-btn active"
                          disabled={!!lack || saving!=='ready'}
                          onClick={() => {
                            const r = craftSupportDoll(profile, doll);
                            onProfileMutated(r.success ? `获得 ${caption(doll.name)} ×2${profile.activeSupportDollId===doll.id?' · 已设为出战人偶':''}` : r.reason);
                          }}
                        >
                          制作×2
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

        )}
        {sub==='workshop' && section==='rest' && (
            <div className="section-card tavern-station" data-town-section="rest">
              <div>
                <div className="section-label"><span>{caption("芙宁旅馆 · 免费休整")}</span></div>
                <div className="rest-stocks">
                  <span>活力 <b>{profile.vitality} / {profile.maxVitality}</b></span>
                  <span>复活币 <b>{profile.reviveCoins}</b></span>
                  <span>{caption("旅者的甘露")} <b>{profile.consumables.remiKiss}</b></span>
                </div>
                <p className="task-note">{caption("恢复全部活力，复活币补至 5 枚，旅者的甘露补至 8 份。已有的多余物资会保留。")}</p>
                {fervorBonus>0 && <p className="task-lack">休整会使战意从 +{fervorBonus}% 降为 0，掉落加成随之重置。</p>}
                <button type="button" className="tide-btn primary" disabled={rested || saving!=='ready'} onClick={() => {
                  const rest=()=>{
                  restAtSeriaTavern(profile);
                  onProfileMutated('已休整 · 活力 ' + profile.vitality + '　复活币 ' + profile.reviveCoins + caption("　旅者的甘露 ") + profile.consumables.remiKiss);
                  };
                  if(fervorBonus>0)ask({title:'恢复活力并重置战意？',confirm:'确认休整',cancel:'保留战意',
                    message:'当前战意 +'+fervorBonus+caption("%，休整后归零。会补满活力，并将复活币和旅者的甘露补至至少 5 枚和 8 份。"),apply:rest});
                  else rest();
                }}>{rested?'活力与补给已充足':caption("免费休整回满活力 · 补充复活币与甘露")}</button>
              </div>
              <div>
                <div className="section-label"><span>出征准备</span></div>
                <p className="task-note">{projectCrystalContract(resolveCrystalContractMode(profile)).label}</p>
                <p className="task-note">料理　{profile.activeMealId?m1Data.mealById[profile.activeMealId]?.name:'未选用'}</p>
                <div className="btn-row">
                  <button className="tide-btn" onClick={()=>jump({sub:'workshop',section:'alchemy'})}>制作药剂</button>
                  <button className="tide-btn" onClick={()=>jump({sub:'workshop',section:'meal'})}>点料理</button>
                  <button className="tide-btn active" onClick={()=>jump({sub:'dungeons'})}>返回出征地图</button>
                </div>
              </div>
            </div>
        )}
        {sub==='workshop' && section==='contract' && (
            <div className="section-card workshop-task" data-town-section="contract">
              <div className="section-label">
                <span>晶体契约 · 免费切换</span>
                <span>有色 {profile.materials.coloredCubes} · 无色 {profile.materials.colorlessCubes}</span>
              </div>
              <div className="btn-row" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
                {(['off', 'fire', 'ice', 'light', 'dark', 'colorless'] as CrystalContractMode[]).map((mode) => {
                  const curMode = resolveCrystalContractMode(profile);
                  const labels: Record<CrystalContractMode, string> = {
                    off: '关闭',
                    fire: '红·火',
                    ice: '蓝·冰',
                    light: '白·光',
                    dark: '黑·暗',
                    colorless: '无色契约 (+45/+45/+65)',
                  };
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={curMode === mode}
                      disabled={saving!=='ready' || curMode===mode}
                      className={`tide-btn ${curMode === mode ? 'active' : ''}`}
                      onClick={() => {
                        profile.crystalContractMode = mode;
                        profile.crystalElement =
                          mode === 'off' || mode === 'colorless' ? null : (mode as ElementType);
                        const proj = projectCrystalContract(mode);
                        onProfileMutated(`晶体契约已切换：${proj.label}`);
                      }}
                    >
                      {labels[mode]}
                    </button>
                  );
                })}
              </div>
              <p className="weapon-sub" style={{ marginBottom: 12 }}>
                当前　{projectCrystalContract(resolveCrystalContractMode(profile)).label}。开启契约后每次新出征消耗 1 个对应晶块，不足时本局停用。续玩沿用上次的契约。
              </p>

              <div className="contract-choices">
                {(['fire','ice','light','dark','colorless'] as CrystalContractMode[]).map(mode=>
                  <p key={mode}>{projectCrystalContract(mode).label} · 消耗 1 个{mode==='colorless'?'无色':'有色'}晶块</p>)}
              </div>
            </div>
        )}
        {sub==='workshop' && section==='meal' && (
              <div className="section-card workshop-task" data-town-section="meal">
              <div className="section-label">
                <span>{caption("弯月酒馆 · 出征料理")}</span><span>金币 {profile.materials.gold.toLocaleString()}</span>
              </div>
              <div className="bag-list">
                {m1Data.tavernMeals.map((meal) => (
                  <div key={meal.id} className="bag-row">
                    <div>
                      <strong style={{ color: '#f4d68c', fontSize: 12 }}>{caption(meal.name)}</strong>
                      <div className="weapon-sub">{caption(meal.summary)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={saving!=='ready' || profile.activeMealId === meal.id || profile.materials.gold < meal.costGold}
                      title={profile.activeMealId === meal.id ? '已选用这份料理' : profile.materials.gold < meal.costGold ? '金币不足' : '选用后替换已选料理'}
                      className={`tide-btn ${profile.activeMealId === meal.id ? 'active' : ''}`}
                      onClick={() => {
                        const order=()=>{
                        if (orderTavernMeal(profile, meal)) {
                          onProfileMutated(`已享用【${caption(meal.name)}】！`);
                        } else {
                          onProfileMutated(`金币不足 (需 ${meal.costGold})`);
                        }
                        };
                        if (profile.activeMealId)ask({title:'替换出征料理？',confirm:'确认替换',message:'「'+caption(meal.name)+'」将替换「'+
                          m1Data.mealById[profile.activeMealId]?.name+'」，另付 '+meal.costGold.toLocaleString()+' 金币。原料理的费用不返还。',apply:order});
                        else order();
                      }}
                    >
                      {profile.activeMealId === meal.id ? '已选用' : profile.materials.gold<meal.costGold?'还缺 '+(meal.costGold-profile.materials.gold)+' 金币':'选用 · '+meal.costGold+' 金币'}
                    </button>
                  </div>
                ))}
              </div>
              <p className="weapon-sub">新出征使用已选料理。续玩保留房门记录中的契约和料理。</p>
              </div>
        )}
        {sub==='workshop' && section==='upgrade' && (
            <WorkshopUpgradesPanel
              account={account}
              profile={profile}
              onUpgradeWorkshop={onUpgradeWorkshop}
            />
        )}
        {sub==='workshop' && section==='market' && (
              <section className="section-card" data-town-section="market" aria-label={caption("游商里德黑市")}>
                <div className="section-label">
                  <span>{caption("游商里德黑市 · 金币")} {profile.materials.gold.toLocaleString()}</span>
                  <span>连续未遇 {profile.gabrielMissStreak ?? 0} 次 · 第 8 次必遇</span>
                </div>
                {profile.gabrielOffer && !profile.gabrielOffer.closed ? (
                  <div className="bag-list">
                    {profile.gabrielOffer.lines.map((line) => (
                      <div key={line.offerKey} className="bag-row">
                        <div>
                          <strong style={{ fontSize: 12, color: '#ffd43b' }}>{line.title}</strong>
                          <div className="weapon-sub">
                            原价 {line.listPriceGold.toLocaleString()} 金 → 折后 {line.finalPriceGold.toLocaleString()} 金 (-{line.discountPct}%)
                          </div>
                        </div>
                        <button
                          type="button"
                          className="tide-btn primary"
                          disabled={saving!=='ready' || line.purchased || profile.materials.gold < line.finalPriceGold}
                          onClick={() => {
                            const cand = structuredClone(profile);
                            if (!cand.gabrielOffer) return;
                            const out = purchaseGabrielOfferLine({
                              candidate: cand,
                              session: cand.gabrielOffer,
                              offerIndex: line.offerIndex,
                            });
                            if (!out.ok) {
                              onProfileMutated(`⚠ ${out.reason}`);
                              return;
                            }
                            const saved = onCommitProfile ? onCommitProfile(cand) : { ok: true };
                            if (!saved.ok) {
                              onProfileMutated(`⚠ 扣款存盘失败（未扣金币）：${saved.error ?? ''}`);
                              return;
                            }
                            Object.assign(profile, cand);
                            onProfileMutated(`${caption("🧳 游商里德黑市成交：")}${line.title}（实扣 ${out.goldSpent?.toLocaleString()} 金）！`);
                          }}
                        >
                          {line.purchased?'已购':profile.materials.gold<line.finalPriceGold?'还缺 '+(line.finalPriceGold-profile.materials.gold)+' 金币':'购买 · '+line.finalPriceGold+' 金币'}
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="tide-btn"
                      onClick={() => ask({title:'放弃本次报价？',confirm:'放弃报价',danger:true,
                        message:'未购买的物品会消失。想稍后再买，可以直接返回其他页面。',apply:()=>{
                        if (profile.gabrielOffer) profile.gabrielOffer.closed = true;
                        onProfileMutated('已放弃本次报价。');
                      }})}
                    >
                      放弃本次报价
                    </button>
                  </div>
                ) : (
                  <div className="empty-path">
                    <strong>暂无报价</strong><p>{caption("转职并达到 Lv.18 后，每次通关主线有 12% 概率遇见游商里德。")}</p>
                    <button className="tide-btn" onClick={()=>setTab(profile.jobId==='slayer_novice'?'job':'dungeons')}>{profile.jobId==='slayer_novice'?'前往职业导师':'前往主线'}</button>
                  </div>
                )}
              </section>

        )}
        {sub==='workshop' && section==='pot' && (
              <section className="section-card" data-town-section="pot" aria-label={caption("陶罐商袖珍罐")}>
                {(() => {
                  const preview = previewDanjinSlotPool(profile, m1Data, danjinSlot);
                  const streak = profile.danjinState?.rareStreakBySlot?.[danjinSlot] ?? 0;
                  return (
                    <>
                      <div className="section-label">
                        <span>{caption("陶罐商袖珍罐 · 金币")} {profile.materials.gold.toLocaleString()}</span>
                        <span>各部位单独计数　保底进度 {streak} / 9</span>
                      </div>
                      <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        <select
                          aria-label={caption("选择陶罐商开罐部位")}
                          className="tide-select"
                          value={danjinSlot}
                          onChange={(e) => setDanjinSlot(e.target.value as ExtendedGearSlot)}
                        >
                          {COMBAT_TWELVE_SLOTS.map((sl) => (
                            <option key={sl} value={sl}>
                              {EXTENDED_SLOT_LABELS_CN[sl]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="tide-btn primary"
                          disabled={saving!=='ready'||!preview.enabled || profile.materials.gold < preview.priceGold}
                          onClick={() => {
                            const cand = structuredClone(profile);
                            const out = openDanjinPotOnCandidate({
                              candidate: cand,
                              world: m1Data,
                              slot: danjinSlot,
                            });
                            if (!out.ok || !out.item) {
                              onProfileMutated(`⚠ ${out.reason ?? '开罐失败'}`);
                              return;
                            }
                            const saved = onCommitProfile ? onCommitProfile(cand) : { ok: true };
                            if (!saved.ok) {
                              onProfileMutated(`${caption("⚠ 陶罐商存盘失败（未扣款）：")}${saved.error ?? ''}`);
                              return;
                            }
                            Object.assign(profile, cand);
                            setDanjinResult('刚刚开出「'+gearName(out.item)+'」 · '+gearGrades[out.item.rarity]+' · 已放入行囊');
                            onProfileMutated(
                              `${caption("陶罐商开出【")}${gearName(out.item)}】（${gearGrades[out.item.rarity]}${out.pityTriggered ? ' · 触发10抽保底' : ''}），消耗 ${out.goldSpent?.toLocaleString()} 金币`,
                            );
                          }}
                        >
                          {preview.enabled ? `${caption("开启陶罐商 (")}${preview.priceGold.toLocaleString()} 金)` : '暂不可开'}
                        </button>
                      </div>
                      <p className="weapon-sub">
                        {preview.enabled
                          ? `可开出 ${preview.candidateCount} 件 · 概率 稀有 ${(preview.rarityWeights.rare * 100).toFixed(1)}% / 神器 ${(preview.rarityWeights.unique * 100).toFixed(1)}% / 传说 ${(preview.rarityWeights.legendary * 100).toFixed(1)}%`
                          : preview.disabledReason}
                      </p>
                      {preview.enabled && profile.materials.gold<preview.priceGold && <p className="task-lack">还缺 {(preview.priceGold-profile.materials.gold).toLocaleString()} 金币</p>}
                      {danjinResult && <p className="task-gain" role="status">{danjinResult} <button className="tide-btn" onClick={()=>jump({sub:'inventory'})}>查看行囊</button></p>}
                    </>
                  );
                })()}
              </section>
        )}

        {sub === 'inventory' && <React.Suspense fallback={<span>正在打开行囊…</span>}><Inventory visit={jump} initialSlot={current.gearSlot} initialTemplate={current.gearTemplate} request={bagRequest} onRequestHandled={()=>setBagRequest(undefined)} sources={section==='sources'}
          openMap={()=>jump({sub:'dungeons'})} openForge={(slot,uid)=>{selectForge(slot,uid);setTab('forge');}}
          openMaterial={item=>{jump({sub:'forge',section:'material'});setMaterialSlot(gearSlot(item));setMaterialBagUid(item.uid);}}
          focusGoal={focusGoal} onTarget={()=>setWorkshopTarget(undefined)} openWorkshop={id=>{setWorkshopTarget(id);setTab('workshop');}} key={[profile.characterId,current.gearSlot,current.gearTemplate].join(':')} profile={profile} recentInputs={recentInputs} clubFourStatBonus={resolveAdventureClubProgress(account.clubLedger?.adventureClubExp ?? 0).statBonusAllFour} world={m1Data} core={coreData}
          go={id=>locateStage(id)} changed={onProfileMutated} deposit={onDepositVault}
          swapKey={battleKey('WeaponSwap',account.keybindings,null)}
          openEnchant={(slot,uid)=>{selectForge(slot,uid);jump({sub:'forge',section:'enchant'});setEnchantTarget({slot,uid});}}
          uniqueVault={uniqueVault} setUniqueVault={setUniqueVault} depositMissing={onDepositMissing}
          vault={account.sharedVault} withdraw={onWithdrawVault}/></React.Suspense>}
        {sub === 'equipment' && (
          <React.Suspense fallback={<span>正在打开穿戴与套装…</span>}>
            <Wardrobe visit={jump} profile={profile} vault={account.sharedVault} world={m1Data} core={coreData}/>
          </React.Suspense>
        )}
        {sub === 'vault' && (
          <SharedVaultPanel
            initialItem={current.gearTemplate}
            account={account}
            profile={profile}
            uniqueVault={uniqueVault}
            setUniqueVault={setUniqueVault}
            onDepositVault={onDepositVault}
            onWithdrawVault={onWithdrawVault}
          />
        )}

        {/* M5 TAB: ALL 71 BRANCHES ACROSS 18 ORIGINS COMBAT CURRICULUM HALL */}
        {sub === 'curriculum' && (
          <div className="section-card curriculum-book">
            <div className="section-label">
              <span>
                职业实练 · 无需转职
              </span>
              <span>
                已结业 {completedDrills.length} / {curriculum71.totalBranches} · 首次达标可领 8,000 金币和 2 张深渊票
              </span>
            </div>
            <div className="btn-row" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className={`tide-btn ${curriculumFilter === 'all' ? 'active' : ''}`}
                onClick={() => setCurriculumFilter('all')}
              >
                全部 71 分支
              </button>
              <button
                type="button"
                className={`tide-btn ${curriculumFilter === 'current' ? 'active' : ''}`}
                disabled={profile.jobId==='slayer_novice'}
                onClick={() => setCurriculumFilter('current')}
              >
                当前职业
              </button>
              <button
                type="button"
                className={`tide-btn ${curriculumFilter === 'base' ? 'active' : ''}`}
                onClick={() => setCurriculumFilter('base')}
              >
                基础 28 职
              </button>
              <button
                type="button"
                className={`tide-btn ${curriculumFilter === 'voyage' ? 'active' : ''}`}
                onClick={() => setCurriculumFilter('voyage')}
              >
                远航 43 职
              </button>
              <button
                type="button"
                className={`tide-btn ${curriculumFilter === 'unclaimed' ? 'active' : ''}`}
                onClick={() => setCurriculumFilter('unclaimed')}
              >
                待领奖 {rewardsReady}
              </button>
              <button type="button" className="tide-btn" aria-pressed={curriculumFilter==='unfinished'}
                onClick={()=>setCurriculumFilter('unfinished')}>未达标</button>
              <input type="search" className="tide-select" aria-label="查找实练课题" placeholder="职业、招式或课题"
                value={drillQuery} onChange={event=>setDrillQuery(event.target.value)}/>
              <select
                className="tide-select"
                aria-label="按职业起点筛选"
                value={curriculum71.families.includes(curriculumFilter) ? curriculumFilter : ''}
                onChange={(e) => setCurriculumFilter(e.target.value || 'all')}
              >
                <option value="">按 {curriculum71.families.length} 职业起点筛选…</option>
                {curriculum71.families.map((fam) => (
                  <option key={fam} value={fam}>
                    {caption(fam)}
                  </option>
                ))}
              </select>
              <span className="task-gain">{lessons.length} 项</span>
            </div>
            <div className="bag-list drill-catalog">
              {!lessons.length && <div className="empty-path">
                <strong>{curriculumFilter==='unclaimed' && !rewardsReady?'没有待领取的课题奖励':'没有匹配的课题'}</strong>
                <p>用演练指定的招式完成目标，回城后可领取首次结业奖励。</p>
                <button className="tide-btn" onClick={()=>{setDrillQuery('');setCurriculumFilter('all');}}>查看全部课题</button>
              </div>}
              {lessons.map((b) => {
                  const isDone = completedDrills.includes(b.id);
                  const job=b.playableClassId;
                  return (
                    <div key={b.id} className="bag-row" data-course={job}>
                      <img src={portraitURL(job)} alt="" loading="lazy"/>
                      <div>
                        <strong style={{ color: isDone ? '#6df59a' : b.directPlayable ? '#ffd43b' : '#dfd4c0', fontSize: 12 }}>
                          {b.profession} · {b.drillCategory}　{isVoyage(job)?'远航流派':JOB_LABELS_CN[job].lineageCn}
                          {job===profile.jobId?' · 当前职业':''}
                          {isDone ? ' ✓ 已结业' : ''}
                        </strong>
                        <div className="weapon-sub">{b.objective}</div>
                        <DrillMoves skills={coreData.classPacks[job].skills} category={b.drillCategory} keys={account.keybindings} pad={controller}/>
                      </div>
                      <div className="btn-row">
                        <button
                          type="button"
                          className="tide-btn primary"
                          onClick={() => onLaunchCurriculumDrill(b)}
                        >
                          {isDone?'再次演练':'进场演练'}
                        </button>
                        {claimable(b.id) && <button
                          type="button"
                          className="tide-btn active"
                          disabled={saving!=='ready'}
                          onClick={() => {
                            const out = completeCurriculumDrill(profile, b.id);
                            onProfileMutated(
                              out.newlyCompleted
                                ? `✓ 课题 #${b.index}【${b.profession}】结业！金币 +8,000 · 深渊票 +2 (${out.totalCompleted}/71)`
                                : `⚠ ${out.reason ?? '该课题尚未在修炼场完成实练'}`
                            );
                          }}
                        >
                          结业领奖
                        </button>}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* TAB 8: Full 20 T0 Subclasses Hall + Lv.18 + Lv.35 Steal + Lv.50 1st Awakening + Lv.75 2nd Awakening */}
        {tab === 'job' && !section && (
            <div className="section-card mentor-home">
              <div className="section-label">
                <span>职业导师 · {PLAYABLE_CLASSES.length} 职</span>
                <span>当前职业　{jobLabel}</span>
              </div>
              {profile.worldMilestones.includes('starting_job') && (profile.level<18 || !profile.clearedDungeons.includes('gf_shadow_thunderland')) &&
                <p className="fragment-note">{caption("已选初始职业。达到 Lv.18 并通关夜幕雷墟后可接取转职试炼。")}</p>}
              {canPickStartingJob(profile) && !activeRunCheckpoint && <CharacterChoice mode="existing" world={m1Data} core={coreData}
                displayTitleMode={displayTitleMode}
                onChoose={(_,job)=>{
                  if(job!=='slayer_novice' && pickStartingJob(profile,job,m1Data.gearPool))
                    onProfileMutated('初始职业已选 · '+JOB_LABELS_CN[job].base);
                }}/>}
              {!equippedWpn && <div className="unarmed-guide" role="status">
                <strong>主武器槽为空</strong>
                <p>首次转职缺少适用装备时，导师会赠送一件入门装备。再次切换职业不会补发。</p>
                <div className="btn-row">
                  {bagWeapon && <button className="tide-btn active" onClick={()=>setTab('bag')}>到背包穿戴 · {gearName(bagWeapon)}</button>}
                  {storedWeapon && <button className="tide-btn" onClick={()=>{
                    onWithdrawVault(storedWeapon.uid);
                    setTab('bag');
                  }}>从金库取回 · {gearName(storedWeapon)}</button>}
                  <button className="tide-btn" onClick={()=>setTab('workshop')}>去{WORKSHOP_DISPLAY_NAME}</button>
                </div>
              </div>}
              <ProfessionTraining key={profile.characterId} profile={profile} core={coreData} world={m1Data}
                keys={account.keybindings} pad={controller} changed={onProfileMutated}
                blocked={!!(activeRunCheckpoint||profile.pendingSettlement||profile.activeRun)}
                launch={onStartLesson} locate={()=>locateStage('gf_shadow_thunderland',true)}/>
            </div>

        )}
        {tab==='job' && section==='awakening' && (
            <div className="section-card mentor-ascension" data-town-section="awakening">
              <div className="section-label">
                <span>职业觉醒 · {jobLabel}</span>
                <span>已完成 {profile.awakeningTier??0} / 3</span>
              </div>
              <div className="mentor-shortcuts">
                <button className="tide-btn" onClick={()=>setTab('albert')}>
                  {hasAlbertStealEligibility(profile)?'偷师战术与借技':isClassicT0Job(profile.jobId)?caption("前往洛奇试炼"):'学习偷师战术'}
                </button>
                {profile.jobId==='slayer_novice' && <button className="tide-btn" onClick={()=>setTab('job')}>先完成转职</button>}
                <button className="tide-btn" onClick={()=>setTab('quickslots')}>调整快捷栏</button>
              </div>
              <div className="bag-row" style={{ marginBottom: 8 }}>
                <div>
                  <strong style={{ color: '#ffd43b', fontSize: 13 }}>
                    Lv.50　{jobMeta.firstAwakening}
                  </strong>
                  <div className="weapon-sub">
                    技能攻击力 +15% · 一觉必杀 {bindingAt('R')}。转职并达到 Lv.50，下列凭证任选其一。
                    {(profile.awakeningTier??0)<1 && !awaken1Ready && <div className="requirement-links">
                      <button className="tide-btn" onClick={()=>setTab('tower')}>{caption("暮钟塔 30 层")}</button>
                      {['und_shadow_labyrinth','snow_skasa_lair','ancient_kings_ruin','ancient_vilmark'].map(id=>
                        <button className="tide-btn" key={id} onClick={()=>locateStage(id,true)}>{m1Data.dungeonById[id].name}</button>)}
                    </div>}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!awaken1Ready}
                  className={`tide-btn ${awaken1Ready ? 'primary' : ''}`}
                  onClick={() => {
                    const runAwaken = (tier: AwakeningCeremonyTier, label: string) => {
                      const out = commitAwakeningAndBuildCeremony({
                        profile,
                        tier,
                        persistCandidate: (cand) => (onCommitProfile ? onCommitProfile(cand) : { ok: true }),
                      });
                      if (!out.ok || !out.script) {
                        onProfileMutated(`⚠ ${out.error ?? '觉醒保存失败，请重试。'}`);
                        return;
                      }
                      setActiveCeremony(out.script);
                      onProfileMutated(label);
                    };
                    runAwaken(1, `晋升【${getAwakeningTitleForJob(profile.jobId, 1)}】，解锁一觉必杀 [${battleKey('R',account.keybindings,controller)}]。`);
                  }}
                >
                  {(profile.awakeningTier ?? 0) >= 1 ? '已一觉' : '执行一觉'}
                </button>
              </div>

              <div className="bag-row" style={{ marginBottom: 8 }}>
                <div>
                  <strong style={{ color: '#ff8a34', fontSize: 13 }}>
                    Lv.75　{jobMeta.secondAwakening}
                  </strong>
                  <div className="weapon-sub">
                    技能攻击力 +22% · 二觉必杀 {bindingAt('T')}{caption("。完成一觉并达到 Lv.75，通关任一指定关卡或完成青漪武斗大会。")}
                    {(profile.awakeningTier??0)<2 && !awaken2Ready && <div className="requirement-links">
                      {['oc_kartel_hq','tg_awakening_mystery'].map(id=><button className="tide-btn" key={id}
                        onClick={()=>locateStage(id,true)}>{m1Data.dungeonById[id].name}</button>)}
                    </div>}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!awaken2Ready}
                  className={`tide-btn ${awaken2Ready ? 'primary' : ''}`}
                  onClick={() => {
                    const out = commitAwakeningAndBuildCeremony({
                      profile,
                      tier: 2,
                      persistCandidate: (cand) => (onCommitProfile ? onCommitProfile(cand) : { ok: true }),
                    });
                    if (!out.ok || !out.script) {
                      onProfileMutated(`⚠ ${out.error ?? '二觉保存失败，请重试。'}`);
                      return;
                    }
                    setActiveCeremony(out.script);
                    onProfileMutated(
                      `晋升【${getAwakeningTitleForJob(profile.jobId, 2)}】，解锁二觉必杀 [${battleKey('T',account.keybindings,controller)}]。`
                    );
                  }}
                >
                  {(profile.awakeningTier ?? 0) >= 2 ? '已二觉' : '执行二觉'}
                </button>
              </div>

              <div className="bag-row mirror-choice" style={{ marginBottom: 8 }}>
                <div>
                  <strong style={{ color: '#ff5470', fontSize: 13 }}>
                    Lv.85　真·觉醒
                  </strong>
                  <div className="weapon-sub">
                    本源技攻 +30%　·　真觉必杀 [{bindingAt('Y')}]　·　基础冷却 {currentSkills.find(s=>s.slotKey==='Y')?.cooldownSec??'—'} 秒
                  </div>
                  <div className="weapon-sub">
                    {(profile.awakeningTier??0)>=3 ? '施放真觉时，关联的觉醒也会进入冷却。' :
                      awaken3Ready ? '已满足觉醒条件。选择共享冷却的技能后，点击执行真觉。' :
                      caption("达到 85 级并完成二觉，再通过心魔试炼或绝境高塔第 100 层。用三种招式命中心魔，并破招或避开一次攻击即可破镜。")}
                  </div>
                  <div className="btn-row" style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className="tide-btn primary"
                      disabled={profile.level < 85 || (profile.awakeningTier ?? 0) < 2}
                      onClick={onStartTrueAwakeningTrial}
                    >
                      ⚔ 挑战真·觉醒个人心魔试炼 {profile.trueAwakeningTrialCleared ? '(已通过 ✓)' : ''}
                    </button>
                  </div>
                  <div className="btn-row cooldown-links" role="group" aria-label="真觉共享冷却">
                    <span>共享冷却</span>
                    <button
                      type="button"
                      aria-pressed={(profile.trueAwakeningLink ?? 'first')==='first'}
                      className={`tide-btn ${(profile.trueAwakeningLink ?? 'first') === 'first' ? 'active' : ''}`}
                      onClick={() => {
                        setTrueAwakeningLink(profile, 'first');
                        onProfileMutated('真觉将与一觉共享冷却。');
                      }}
                    >
                      关联一觉 ({bindingAt('R')})
                    </button>
                    <button
                      type="button"
                      aria-pressed={profile.trueAwakeningLink==='second'}
                      className={`tide-btn ${profile.trueAwakeningLink === 'second' ? 'active' : ''}`}
                      onClick={() => {
                        setTrueAwakeningLink(profile, 'second');
                        onProfileMutated('真觉将与二觉共享冷却。');
                      }}
                    >
                      关联二觉 ({bindingAt('T')})
                    </button>
                  </div>
                </div>
                <button
                  ref={awakeningAction}
                  type="button"
                  disabled={!awaken3Ready}
                  className={`tide-btn ${awaken3Ready ? 'primary' : ''}`}
                  onClick={() => {
                    const out = commitAwakeningAndBuildCeremony({
                      profile,
                      tier: 3,
                      persistCandidate: (cand) => (onCommitProfile ? onCommitProfile(cand) : { ok: true }),
                    });
                    if (!out.ok || !out.script) {
                      onProfileMutated(`⚠ ${out.error ?? '真觉保存失败，请重试。'}`);
                      return;
                    }
                    setActiveCeremony(out.script);
                    onProfileMutated(`完成真觉，本源技攻 +30%，解锁终结技 [${battleKey('Y',account.keybindings,controller)}]。`);
                  }}
                >
                  {(profile.awakeningTier ?? 0) >= 3 ? '已真觉' : '执行真觉'}
                </button>
              </div>
              {activeCeremony && (
                <AwakeningCeremony
                  script={activeCeremony}
                  coreData={coreData}
                  keybindings={account.keybindings}
                  lowFlash={Boolean((account.playOptions ?? DEFAULT_PLAY_OPTIONS).simplifiedEffects)}
                  muted={Boolean((account.playOptions ?? DEFAULT_PLAY_OPTIONS).mute)}
                  onClose={() => setActiveCeremony(null)}
                />
              )}

            </div>
        )}

          </TownTrail.Provider>
        </div>
        {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
        {menu==='reward' && profile.pendingSettlement && pendingFlip && <MenuLayer name="reward" title="领取通关奖励" onClose={()=>setMenu(undefined)}>
          <section className="menu-window recovered-clear">
            <div className="menu-title">
              <h2>{savedStageName(profile.pendingSettlement)} · {profile.pendingSettlement.styleRank}</h2>
              <span>通关奖励待领取</span>
              <button type="button" className="tide-btn" data-default-focus data-gamepad-back onClick={()=>setMenu(undefined)}>稍后领取</button>
            </div>
            <div className="pause-card dungeon-clear">
              <p>经验 +{profile.pendingSettlement.expGain.toLocaleString()}　金币 +{profile.pendingSettlement.goldGain.toLocaleString()}　{rewardLines(profile.pendingSettlement).join(' · ')}</p>
              <FlipChoices key={profile.pendingSettlement.rewardId} profile={profile} flip={profile.pendingSettlement} after={pendingFlip} world={m1Data} core={coreData}
                redeem={(...args)=>{
                  const error=onRedeemPending(...args);
                  if (!error) setMenu(undefined);
                  return error;
                }}/>
            </div>
          </section>
        </MenuLayer>}
        {menu === 'directory' && <TownDirectory current={current} pins={pins} world={m1Data} profile={profile}
          close={() => setMenu(undefined)} go={jump} controller={controller}/>}
        {menu === 'status' && <CharacterStatus core={coreData} profile={profile} account={account} world={m1Data}
          job={jobLabel} sp={remainingSp} tp={remainingTp} close={() => setMenu(undefined)} go={jump}/>}
      </div>
    </div>
  );
};
