// The same core as a module: sheet-core.js is a classic script that sets window.SheetCore, and
// importing it for its side effect runs it once.
import "./sheet-core.js";

const SheetCore = window.SheetCore;
export default SheetCore;
export const { create, closeAll, dragSpeed, flung, settle } = SheetCore;
