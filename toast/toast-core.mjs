// The same core as a module: toast-core.js is a classic script that sets window.ToastCore, and
// importing it for its side effect runs it once.
import "./toast-core.js";

const ToastCore = window.ToastCore;
export default ToastCore;
export const { create } = ToastCore;
