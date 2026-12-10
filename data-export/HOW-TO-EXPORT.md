# Exporting POS sales data

The live POS (noko-pos.vercel.app) syncs to Supabase project
`ehwbbuuepehsbpjxsfaa` ("nokonoko"). That project is **paused** (resumable until
13 Nov 2027), so the app has been falling back to **browser localStorage**.
Orders made since the pause exist only in the browser on the device(s) you used
the POS on.

**Export before resuming the project.** Once Supabase is reachable again, the
app replaces the device's order history with the database's copy, which
doesn't have the post-pause orders.

| localStorage key        | Contents                                   |
|-------------------------|--------------------------------------------|
| `noko_orders_v1`        | Every completed order (`CompletedOrder[]`) |
| `noko_deleted_menu_v1`  | IDs of menu items you deleted              |

Price edits and custom products are stored only in Supabase. They will come back
when the project is resumed; until then the menu shows the defaults in
`lib/pos-context.tsx`.

## Pull it off a laptop/desktop browser

1. On the tablet/phone/laptop you ran the POS on, open
   https://noko-pos.vercel.app/pos in the same browser you used.
2. Open the dev console (desktop Chrome: Cmd+Opt+J). On an iPad, connect it to
   a Mac and use Safari > Develop > [device].
3. Paste this and press Enter. It downloads `noko-pos-backup-YYYY-MM-DD.json`:

```js
(() => {
  const keys = ['noko_orders_v1', 'noko_deleted_menu_v1'];
  const out = { exportedAt: new Date().toISOString(), origin: location.origin };
  for (const k of keys) { try { out[k] = JSON.parse(localStorage.getItem(k)); } catch { out[k] = localStorage.getItem(k); } }
  const n = Array.isArray(out.noko_orders_v1) ? out.noko_orders_v1.length : 0;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
  a.download = `noko-pos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  console.log(`Exported ${n} orders`);
})();
```

4. Put the downloaded file in this `data-export/` folder.

## On an iPad or iPhone (Safari bookmark)

1. In Safari, open any page and tap Share → **Add Bookmark**. Name it
   `Noko backup` and save.
2. Open Bookmarks, tap **Edit**, tap `Noko backup`, and replace its address with
   the whole line below (it must start with `javascript:`). Tap Done.
3. Open https://noko-pos.vercel.app/pos, then open Bookmarks and tap
   `Noko backup`. Tap **Download** if Safari asks. An alert shows how many orders
   were saved.
4. The file is in Files → Downloads. AirDrop it to the Mac.

This version contains no quote marks, because iOS Notes and Messages turn
`'` into `’`, which silently breaks a bookmark (no pop-up at all).

```
javascript:(function(){var K=[/noko_orders_v1/.source,/noko_deleted_menu_v1/.source],o={exportedAt:new Date().toISOString(),origin:location.origin};K.forEach(function(k){var v=localStorage.getItem(k);try{o[k]=JSON.parse(v)}catch(e){o[k]=v}});var n=Array.isArray(o[K[0]])?o[K[0]].length:0;var a=document.createElement(/a/.source);a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)]));a.download=/noko-pos-backup-/.source+new Date().toISOString().slice(0,10)+/.json/.source;document.body.appendChild(a);a.click();setTimeout(function(){alert(/Backup orders: /.source+n)},300)})();
```

If you use the POS on more than one device, each one has its own separate
history: back up every device.

The app's **Order History → CSV export** also works, but it is a flattened
report. The JSON above is lossless and can be re-imported.
