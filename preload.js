// Ponte entre as páginas do Vitral e o processo principal (o outro lado é src/app/ipc.js).
// O anfitrião da área de trabalho (vitral://app/desktop/...) e o editor de temas recebem cada um
// só o que usam.
const { contextBridge, ipcRenderer } = require('electron');

const siteIcon = (url) => ipcRenderer.invoke('site:icon', url);
const media = {
  now: () => ipcRenderer.invoke('media:now'),
  command: (c) => ipcRenderer.invoke('media:command', c),
  onChange: (fn) => ipcRenderer.on('media', (_e, np) => fn(np)),
};

if (location.protocol === 'vitral:' && location.pathname.startsWith('/desktop/')) {
  // Anfitrião dos cartões da área de trabalho.
  contextBridge.exposeInMainWorld('vitral', {
    desktop: {
      getLayout: () => ipcRenderer.invoke('desktop:getLayout'),
      onTheme: (fn) => ipcRenderer.on('desktop:theme', (_e, payload) => fn(payload)),
      setCard: (name, spec) => ipcRenderer.invoke('desktop:setCard', name, spec),
      openUrl: (url) => ipcRenderer.invoke('desktop:openUrl', url),
      siteIcon,
      gallery: () => ipcRenderer.invoke('desktop:gallery'),
      openGallery: () => ipcRenderer.invoke('desktop:openGallery'),
      getBoxes: () => ipcRenderer.invoke('boxes:get'),
      onBoxes: (fn) => ipcRenderer.on('boxes:state', (_e, data) => fn(data)),
      updateBoxes: (op) => ipcRenderer.invoke('boxes:update', op),
      itemIcon: (id) => ipcRenderer.invoke('boxes:icon', id),
      openItem: (id) => ipcRenderer.invoke('boxes:open', id),
      itemMenu: (id) => ipcRenderer.invoke('boxes:itemMenu', id),
      boxMenu: (id) => ipcRenderer.invoke('boxes:boxMenu', id),
      focusBox: (id, on) => ipcRenderer.invoke('boxes:focus', id, on),
      onBoxSearch: (fn) => ipcRenderer.on('boxes:search', (_e, id) => fn(id)),
      onProfile: (fn) => ipcRenderer.on('desktop:profile', (_e, p) => fn(p)),
      openProfile: () => ipcRenderer.invoke('desktop:openProfile'),
      openReader: () => ipcRenderer.invoke('leitor:open'),
      openAtelie: () => ipcRenderer.invoke('atelie:open'),
      agendaRaise: () => ipcRenderer.invoke('agenda:raise'),
      agendaLower: () => ipcRenderer.invoke('agenda:lower'),
      agendaRange: (from, to) => ipcRenderer.invoke('agenda:range', from, to),
      agendaUpdate: (op) => ipcRenderer.invoke('agenda:update', op),
      agendaPending: (today) => ipcRenderer.invoke('agenda:pending', today),
      rotinaGet: (dia) => ipcRenderer.invoke('rotina:get', dia),
      rotinaUpdate: (op) => ipcRenderer.invoke('rotina:update', op),
      tasksAutoOpen: (today) => ipcRenderer.invoke('tasks:autoOpen', today),
      tasksShown: (today) => ipcRenderer.invoke('tasks:shown', today),
      onTasksOpen: (fn) => ipcRenderer.on('tasks:open', () => fn()),
      onAgendaChanged: (fn) => ipcRenderer.on('agenda:changed', () => fn()),
      onAgendaOpen: (fn) => ipcRenderer.on('agenda:open', (_e, day) => fn(day)),
      systemNow: () => ipcRenderer.invoke('system:now'),
      onSystem: (fn) => ipcRenderer.on('system:stats', (_e, s) => fn(s)),
      procsWatch: (on) => ipcRenderer.invoke('system:procsWatch', on),
      onProcs: (fn) => ipcRenderer.on('system:procs', (_e, list) => fn(list)),
      killProcess: (name) => ipcRenderer.invoke('system:kill', name),
    },
    media,
  });
} else {
  // Editor de temas.
  contextBridge.exposeInMainWorld('vitral', {
    status: () => ipcRenderer.invoke('status'),
    themes: {
      list: () => ipcRenderer.invoke('themes:list'),
      defaults: () => ipcRenderer.invoke('themes:defaults'),
      save: (t) => ipcRenderer.invoke('themes:save', t),
      remove: (id) => ipcRenderer.invoke('themes:remove', id),
      apply: (id) => ipcRenderer.invoke('themes:apply', id),
    },
    wallpapers: () => ipcRenderer.invoke('wallpapers:list'),
    siteIcon,
    media,
    pickFolder: () => ipcRenderer.invoke('pick:folder'),
    profile: {
      get: () => ipcRenderer.invoke('profile:get'),
      setName: (name) => ipcRenderer.invoke('profile:setName', name),
      pickPhoto: () => ipcRenderer.invoke('profile:pickPhoto'),
      savePhoto: (dataUrl) => ipcRenderer.invoke('profile:savePhoto', dataUrl),
      removePhoto: () => ipcRenderer.invoke('profile:removePhoto'),
    },
    screens: () => ipcRenderer.invoke('screens:list'),
    pickScreenMedia: () => ipcRenderer.invoke('screens:pickMedia'),
    boxes: {
      get: () => ipcRenderer.invoke('boxes:get'),
      update: (op) => ipcRenderer.invoke('boxes:update', op),
    },
    browser: {
      open: () => ipcRenderer.invoke('browser:open'),
      settings: () => ipcRenderer.invoke('browser:settings'),
      exportTheme: () => ipcRenderer.invoke('browser:exportTheme'),
    },
    onOpenTab: (fn) => ipcRenderer.on('open-tab', (_e, r) => fn(r)),
    onApplied: (fn) => ipcRenderer.on('theme-applied', (_e, r) => fn(r)),
  });
}
