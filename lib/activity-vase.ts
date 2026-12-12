export const vaseKey = 'activity-vase';
export const vaseFlowerChoices = [
  {key: 'activity-dog-walk', label: '遛狗', colorName: '棕花', color: '#8b593e'},
  {key: 'activity-exercise', label: '运动', colorName: '绿花', color: '#3d8557'},
  {key: 'activity-reading', label: '阅读', colorName: '蓝花', color: '#366cba'},
  {key: 'activity-family', label: '亲子活动', colorName: '黄花', color: '#d49a16'},
] as const;
export type VaseFlowerKey = typeof vaseFlowerChoices[number]['key'];
export type VaseMarkKey = typeof vaseKey | VaseFlowerKey;
export type VaseMark = {day: string; iconKey: VaseMarkKey};
export function isVaseMarkKey(key: unknown): key is VaseMarkKey {
  return key === vaseKey || vaseFlowerChoices.some(choice => choice.key === key);
}
export function vaseForDay(marks: VaseMark[], day: string) {
  const keys = new Set(marks.filter(mark => mark.day === day).map(mark => mark.iconKey));
  return {placed: keys.has(vaseKey), flowers: vaseFlowerChoices.filter(choice => keys.has(choice.key)).map(choice => choice.key)};
}
