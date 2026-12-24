// Shared MediaWiki API helper with retry.
const API = 'https://bee-swarm-simulator.fandom.com/api.php';
export async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'BSSCraftingPlanner-db-updater/1.0' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.error) throw new Error(JSON.stringify(j.error));
      return j;
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
    }
  }
}
