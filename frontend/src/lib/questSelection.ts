/** Pure squad selection logic shared by the quest UI and tests. */
export function toggleQuestMember(current: number[], id: number, eligible: boolean): number[] {
  if (current.includes(id)) return current.filter(member => member !== id);
  if (!eligible || current.length >= 3) return current;
  return [...current, id];
}

export function strongestQuestMembers(fighters: {id: number; power: number}[]): number[] {
  return [...fighters].sort((a, b) => b.power - a.power || a.id - b.id).slice(0, 3).map(f => f.id);
}
