/**
 * Bola donani sudrayotganda 3D qahramon bir zum chizilmay turadi: bor kuch barmoq ostidagi harakatga beriladi.
 * (Oddiy modul o‘zgaruvchisi — React qayta chizmasin.)
 */
let until = 0;
export const holdStill = () => void (until = Infinity);
export const release = () => void (until = performance.now() + 250);
export const isQuiet = () => performance.now() < until;
