# A guest's phone as player one

Block Ice and Block Jam each have one local player. The phone shares that player with the computer. The other places in a solo match are filled by the game as usual.

## Optional site build

Use Blockyard's usual setup. Next to the checkout, supply the [Controller+ SDK v0.40.3](https://github.com/controller-plus/sdk/tree/be420f1a948c7a68496d1b4beb4b4e3395829b78) as `../sdk`. No SDK package install is needed.

```sh
git -C ../sdk rev-parse HEAD  # be420f1a948c7a68496d1b4beb4b4e3395829b78
PHONE_SDK=../sdk npm run build
PHONE_SDK=../sdk npm run dev -- --bind localhost blockice blockjam
```

The site build checks the pinned source and license together. It serves the original browser modules and SDK Integration License v0.1 under `/phone/0.40.3/`. Keep the license with them. Serve `.mjs` as JavaScript. To turn this off, unset `PHONE_SDK` and rebuild. Ordinary builds omit the adapter, SDK and service. For a loopback room fixture only, set `PHONE_RELAY=http://127.0.0.1:49240` on the same command. There is no fallback.

## Play

1. On the computer, choose a game and open **Play now**. As a guest, choose **Use a phone**, read the service notice and choose **Connect**. Keep the invitation private. Anyone with it could take control of P1.
2. Scan the code on the computer with the phone camera. Open the invitation in the phone browser and join, or use **Enter code** if a short code is shown. Skip naming. Look for **P1 Phone** on both screens. No app or account is needed.
3. Tap **Play**, a bot level and a team. In landscape, steer with the left thumb. Hold **Shoot** and release for a slap shot or release at the top of a jump in Block Jam. Tap **Pass** without the puck or ball to poke or steal. Use **Turbo** with **Pass** to check or shove, or use the single button for that pair. **View** changes the camera. **Teams** returns to the picker.
4. **Pause** offers Resume and the game's own Restart where allowed. Play continues on the server. Reopen the same invitation on a dropped phone while its seat is reserved. To replace it, pause on the computer, choose the phone badge, then **Disconnect** and **Use a phone**. Leaving the game ends pairing.

## What goes over the network

Only Connect or Retry loads the local `src/relay-host.mjs` and its imports and opens a Controller+ room. The computer posts to `https://controller.plus/relay/api/rooms` with the fixed description `sports-pad` / `Sports controls` and a one-phone limit. It uses the service's secure WebSocket on that origin. Peer connections and SDK gamepad discovery are off. The phone opens the service's browser controller. Its code is served independently of the pinned host SDK.

The service handles the invitation, connections, phone identity, control layouts and inputs. It can see network metadata and counts QR joins. Layouts reveal the sport, available actions, team choices and screen changes. The adapter sends no player profile, chat, match state, score or game server address. Only game actions from the assigned seat are accepted. Keep the ordinary build for play without this service.
