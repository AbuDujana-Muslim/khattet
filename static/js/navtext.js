// Turn OSRM maneuvers into short Arabic / English instructions and an arrow angle.
const DIR = {
  ar: { left: 'يساراً', right: 'يميناً', 'slight left': 'قليلاً لليسار', 'slight right': 'قليلاً لليمين', 'sharp left': 'بحدّة لليسار', 'sharp right': 'بحدّة لليمين', straight: 'للأمام', uturn: 'استدر للخلف' },
  en: { left: 'left', right: 'right', 'slight left': 'slight left', 'slight right': 'slight right', 'sharp left': 'sharp left', 'sharp right': 'sharp right', straight: 'straight', uturn: 'make a U-turn' },
};
const ANGLE = { straight: 0, 'slight right': 45, right: 90, 'sharp right': 135, uturn: 180, 'sharp left': -135, left: -90, 'slight left': -45 };

export const stepAngle = (s) => (ANGLE[s.modifier] ?? 0);

export function stepText(s, lang, destName) {
  const L = lang === 'en' ? 'en' : 'ar';
  const d = DIR[L][s.modifier] || '';
  const on = s.name ? (L === 'ar' ? ` إلى ${s.name}` : ` onto ${s.name}`) : '';
  const ar = L === 'ar';
  switch (s.type) {
    case 'depart': return ar ? `انطلق${s.name ? ' على ' + s.name : ''}` : `Head out${s.name ? ' on ' + s.name : ''}`;
    case 'arrive': return ar ? `وصلت إلى ${destName || 'وجهتك'}` : `You have arrived${destName ? ' at ' + destName : ''}`;
    case 'turn': return s.modifier === 'uturn' ? d : ar ? `انعطف ${d}${on}` : `Turn ${d}${on}`;
    case 'end of road': return ar ? `في نهاية الطريق انعطف ${d}${on}` : `At the end of the road turn ${d}${on}`;
    case 'fork': return ar ? `عند التفرّع خذ ${d}` : `At the fork keep ${d}`;
    case 'merge': return ar ? `اندمج ${d}` : `Merge ${d}`;
    case 'on ramp': case 'off ramp': return ar ? `اسلك المنحدر ${d}` : `Take the ramp ${d}`;
    case 'roundabout': case 'rotary': case 'roundabout turn':
      return ar ? `ادخل الدوّار${s.exit ? ' وخذ المخرج ' + s.exit : ''}` : `Enter the roundabout${s.exit ? ' and take exit ' + s.exit : ''}`;
    case 'new name': case 'continue': default:
      return ar ? `تابع ${d || 'للأمام'}${on}` : `Continue ${d || 'straight'}${on}`;
  }
}
