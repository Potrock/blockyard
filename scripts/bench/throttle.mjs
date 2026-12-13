// The same synthetic profile for the hub, a hosted game and Studio.
// Chrome still uses the machine's actual GPU.
export async function throttle(devtools) {
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  await devtools.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 });
  await devtools.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 65,
    downloadThroughput: 1_750_000,
    uploadThroughput: 1_250_000,
  });
}
