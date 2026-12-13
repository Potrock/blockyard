# Blockyard creator kit

Open [start.html](start.html) in your browser for a visual guide. All the examples in this folder work with the normal Studio tools. You can use your own art and materials or follow the optional [art guide](docs/ART.md).

## Play with an example

In **Create → Open ZIP**, choose one of the smaller project archives inside this folder. Keep these ZIPs intact.

- **Compass Garden.zip** pairs a moving orrery in the scene with a miniature on one palm and a voxel lantern in the other. Try **Scene → Hand props → Avatar preview**. Switch between hands, run or jump, and drag the figure to check contact.
- **Postbird Bay.zip** is a delivery quest. Meet Clover, deliver the parcel and check the reward. The included **Postbird Test.json** describes a two-player route for [playtesting](docs/PLAYTEST.md).

Use **Live → Start from local** on a connected server for a private preview. Publishing is separate.

## Make an asset

To carry one object on both palms, import **post.json** and choose **Try in hand**. Set the distance between palms, check **Run** and **Jump**, then choose **Avatar preview → Hand detail** to look underneath. If you move the model too high or low, **Adjust height** brings it back to the palms. See the [motion sheet](images/parcel.png) for the intended contact.

In **Scene → Asset packs**, import one of the JSON files, or drop in your own GLB. The short `quay.json` recipe is an easy first edit. Try changing the cap on the dock light. `pocket.json` shows a saved grip. `airmail.source.json` includes editable models and connected events. `palette.json` lists the built-in colours by finish. [More on asset packs](docs/ASSETS.md).

To make an original GLB in code, edit [orrery.mjs](scripts/orrery.mjs) and run these commands in a fresh folder with Node.js installed. Choose a new output name each time.

```sh
npm install three@0.186.0
node scripts/orrery.mjs Variant.glb
node scripts/assets.mjs --id workshop --name "Workshop" --out workshop.json quay.json Variant.glb --animation variant=Orbit
```

To mix an editable character and a GLB, run `node scripts/assets.mjs --id sky-mail airmail.source.json Orrery.glb --animation orrery=Orbit --out mixed.json`. The delivery quest uses the new pack ID.

For a private library upload, choose **Connect MCP → Art → Use my GLB**. The script supports [approval for a single pack](docs/ASSETS.md#approve-one-private-upload) with `--authorize`. You can also [update one file](docs/ASSETS.md#approve-one-private-upload) using `--extend` and `--replace`.

## Create from your own assistant

Open **Create → Connect MCP** on your Blockyard site. Follow the [connection guide](docs/REMOTE.md) for your client and try one of the [example tasks](ASSISTANT.md). If you already have an MCP connection, the examples work with it. Keep account credentials out of packs and project files.

The kit is available under the included [MIT licence](LICENSE).
