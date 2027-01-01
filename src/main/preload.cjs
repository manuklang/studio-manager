const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (channel) => async (...args) => {
  const { value, error } = await ipcRenderer.invoke(channel, ...args);
  if (error) throw new Error(error);
  return value;
};

contextBridge.exposeInMainWorld('studio', {
  pathOf: (file) => webUtils.getPathForFile(file),
  onCommand: (fn) => { ipcRenderer.on('command', (_event, command) => fn(command)); },
  plugins: { scan: call('plugins:scan'), toggle: call('plugins:toggle'), reveal: call('plugins:reveal'), validate: call('plugins:validate'), export: call('plugins:export') },
  snapshots: { list: call('snapshots:list'), get: call('snapshots:get'), save: call('snapshots:save'), remove: call('snapshots:remove'), export: call('snapshots:export'), import: call('snapshots:import') },
  projects: { load: call('projects:load'), refresh: call('projects:refresh'), open: call('projects:open') },
  catalog: { get: call('catalog:get'), open: call('catalog:open') },
  vault: { list: call('vault:list'), save: call('vault:save'), remove: call('vault:remove'), secret: call('vault:secret'), copy: call('vault:copy') },
  backup: { state: call('backup:state'), configure: call('backup:configure'), folder: call('backup:folder'), create: call('backup:create'), open: call('backup:open'), close: call('backup:close'), restore: call('backup:restore'), reveal: call('backup:reveal'), remove: call('backup:remove') },
  sysex: { list: call('sysex:list'), read: call('sysex:read'), add: call('sysex:add'), update: call('sysex:update'), remove: call('sysex:remove'), import: call('sysex:import'), export: call('sysex:export') },
});
