const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => async (...args) => {
  const { value, error } = await ipcRenderer.invoke(channel, ...args);
  if (error) throw new Error(error);
  return value;
};

contextBridge.exposeInMainWorld('studio', {
  plugins: { scan: call('plugins:scan'), toggle: call('plugins:toggle'), reveal: call('plugins:reveal'), validate: call('plugins:validate'), export: call('plugins:export') },
  snapshots: { list: call('snapshots:list'), get: call('snapshots:get'), save: call('snapshots:save'), remove: call('snapshots:remove'), export: call('snapshots:export'), import: call('snapshots:import') },
  projects: { open: call('projects:open') },
  catalog: { get: call('catalog:get'), open: call('catalog:open') },
  vault: { list: call('vault:list'), add: call('vault:add'), remove: call('vault:remove'), secret: call('vault:secret'), copy: call('vault:copy') },
  sysex: { list: call('sysex:list'), read: call('sysex:read'), add: call('sysex:add'), update: call('sysex:update'), remove: call('sysex:remove'), import: call('sysex:import'), export: call('sysex:export') },
});
