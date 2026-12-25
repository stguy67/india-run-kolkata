/** Character registry. All entries share one skeleton (bone names + rest orientation). */
export const CHARACTERS = {
  arjun: { name: 'Arjun', file: 'arjun.glb', outfit: 'Indigo hoodie, charcoal joggers, white sneakers' },
  kabir: { name: 'Kabir', file: 'kabir.glb', outfit: 'Maroon bomber, olive cargos, black sneakers' },
};
export function registerCharacter(id, def) { CHARACTERS[id] = def; }
