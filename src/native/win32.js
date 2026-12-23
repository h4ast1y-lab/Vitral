// Chamadas nativas do Windows usadas pelo Vitral (via koffi).
// Todo hwnd devolvido é BigInt; as funções aceitam BigInt ou Number.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const dwmapi = koffi.load('dwmapi.dll');
const gdi32 = koffi.load('gdi32.dll');
const advapi32 = koffi.load('advapi32.dll');

const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *cls, const char16_t *name)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)');
const SetWindowRgn = user32.func('int __stdcall SetWindowRgn(intptr_t hwnd, intptr_t rgn, bool redraw)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const SendMessageW = user32.func('intptr_t __stdcall SendMessageW(intptr_t hwnd, uint32_t msg, uintptr_t wparam, intptr_t lparam)');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr_t hwnd)');
const DwmSetWindowAttribute = dwmapi.func('int32_t __stdcall DwmSetWindowAttribute(intptr_t hwnd, uint32_t attr, void *value, uint32_t size)');
const CreateRoundRectRgn = gdi32.func('intptr_t __stdcall CreateRoundRectRgn(int x1, int y1, int x2, int y2, int w, int h)');
const RegGetValueW = advapi32.func('int32_t __stdcall RegGetValueW(intptr_t hkey, const char16_t *subKey, const char16_t *value, uint32_t flags, void *type, _Out_ uint32_t *data, _Inout_ uint32_t *size)');

const GWLP_HWNDPARENT = -8;
const GWL_EXSTYLE = -20;
const WS_EX_NOACTIVATE = 0x08000000;
const GW_HWNDPREV = 3;
const HWND_TOP = 0;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x1;
const SWP_NOMOVE = 0x2;
const SWP_NOACTIVATE = 0x10;
const SWP_NOOWNERZORDER = 0x200;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const CORNERS = { none: 1, round: 2, small: 3 };
const WM_COMMAND = 0x111;
const TOGGLE_DESKTOP_ICONS = 0x7402;
const HKEY_CURRENT_USER = -2147483647; // (HKEY)(LONG)0x80000001
const RRF_RT_REG_DWORD = 0x10;

const big = (v) => BigInt(v || 0);
const orNull = (v) => (big(v) === 0n ? null : big(v));

function hwndOf(win) {
  return win.getNativeWindowHandle().readBigUInt64LE(0);
}

function findProgman() {
  return orNull(FindWindowW('Progman', null));
}

function setOwner(hwnd, owner) {
  SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, owner);
}

// Manda para o fundo sem mexer em posição, tamanho, foco nem na janela dona.
function sendToBottom(hwnd) {
  SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
}

// Põe a janela logo acima de outra (entre ela e a que estava em cima dela), numa chamada só:
// nenhuma outra janela troca de lugar no caminho.
function placeAbove(hwnd, below) {
  const prev = big(GetWindow(below, GW_HWNDPREV));
  if (prev === big(hwnd)) return;
  SetWindowPos(hwnd, prev === 0n ? HWND_TOP : prev, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
}

// Janela que o Windows nunca ativa sozinho (clique, fechar outra janela). Ela ainda pode ser
// ativada pelo próprio Vitral, depois de liberada.
function setNoActivate(hwnd, on) {
  const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
  const next = on ? ex | WS_EX_NOACTIVATE : ex & ~WS_EX_NOACTIVATE;
  if (next !== ex) SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
}

const foreground = () => orNull(GetForegroundWindow());
const activate = (hwnd) => SetForegroundWindow(hwnd);
const isShown = (hwnd) => !!hwnd && IsWindow(hwnd) && IsWindowVisible(hwnd);

// Recorta a janela num retângulo de cantos arredondados (pixels físicos).
function setRoundRegion(hwnd, w, h, r) {
  const rgn = CreateRoundRectRgn(0, 0, Math.round(w) + 1, Math.round(h) + 1, Math.round(r * 2), Math.round(r * 2));
  SetWindowRgn(hwnd, rgn, true); // o Windows passa a ser dono da região
}

function setDwmCorner(hwnd, pref) {
  DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, Int32Array.of(CORNERS[pref] ?? 2), 4);
}

function findDefView() {
  const progman = FindWindowW('Progman', null);
  let dv = progman ? FindWindowExW(progman, 0, 'SHELLDLL_DefView', null) : 0;
  if (big(dv) !== 0n) return big(dv);
  let w = 0;
  for (let i = 0; i < 64; i++) {
    w = FindWindowExW(0, w, 'WorkerW', null);
    if (big(w) === 0n) break;
    dv = FindWindowExW(w, 0, 'SHELLDLL_DefView', null);
    if (big(dv) !== 0n) return big(dv);
  }
  return null;
}

function desktopListView() {
  const dv = findDefView();
  return dv ? orNull(FindWindowExW(dv, 0, 'SysListView32', null)) : null;
}

function areDesktopIconsVisible() {
  const lv = desktopListView();
  return lv ? IsWindowVisible(lv) : true;
}

function setDesktopIconsVisible(visible) {
  if (areDesktopIconsVisible() === !!visible) return;
  const dv = findDefView();
  if (dv) SendMessageW(dv, WM_COMMAND, TOGGLE_DESKTOP_ICONS, 0);
}

function isTransparencyEnabled() {
  const data = [0];
  const size = [4];
  const rc = RegGetValueW(HKEY_CURRENT_USER, 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', RRF_RT_REG_DWORD, null, data, size);
  return rc !== 0 ? true : data[0] !== 0;
}


module.exports = {
  hwndOf, findProgman, setOwner, sendToBottom, placeAbove, setNoActivate, foreground, activate, isShown, setRoundRegion, setDwmCorner,
  findDefView, areDesktopIconsVisible, setDesktopIconsVisible, isTransparencyEnabled,
};
