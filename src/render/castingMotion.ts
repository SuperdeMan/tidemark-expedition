// Angles are local to the right-facing hand. The actor layer mirrors the entire gesture.
const gestures: Record<string,readonly [number,number,number,number,number]> = {
  focus_wand: [-.58,-.12,-.38,.022,3],
  focus_staff: [-1.82,.28,-.96,.065,8],
  focus_totem: [-2.08,.72,-1.03,.115,4],
  focus_cross_near: [-1.32,-.61,-1.05,.034,3],
  focus_cross_far: [-1.02,.11,-.85,.058,4],
};

export function castingMotion(effect:string|undefined, phase:number) {
  const profile = effect && gestures[effect];
  if (!profile) return undefined;
  const [wind,strike,rest,lean,pose]=profile;
  if (phase < 0) return {angle:wind,lean:-lean*.45,pose:2};
  if (phase <= 1) return {angle:wind+(strike-wind)*Math.min(1,.72+phase*.55),lean,pose};
  const recovery = Math.min(1,(phase-1)/3);
  return {angle:strike+(rest-strike)*recovery,lean:lean*(1-recovery),pose:recovery<.8?4:0};
}
