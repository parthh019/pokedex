import React, { useEffect, useMemo, useState } from "react";

type PokemonListItem = { name: string; url: string };
type PokemonDetail = {
  id: number;
  name: string;
  sprites: { front_default: string | null };
  types: { type: { name: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
  abilities: { ability: { name: string } }[];
  height?: number;
  weight?: number;
  base_experience?: number;
  flavor_text?: string | null;
  genus?: string | null;
};

const PAGE_LIMIT = 20;
const FAVORITES_KEY = "pokedex_neo_favorites_v1";
const THEME_KEY = "pokedex_neo_theme";

export default function App(): JSX.Element {
  const [page, setPage] = useState(0);
  const [list, setList] = useState<PokemonListItem[]>([]);
  const [count, setCount] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [detailsCache, setDetailsCache] = useState<Record<string, PokemonDetail | null>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({});

  const [query, setQuery] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [selectedType, setSelectedType] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [theme, setTheme] = useState<'dark'|'light'>(() => {
    try { return (localStorage.getItem(THEME_KEY) as 'dark'|'light') || 'dark'; } catch { return 'dark'; }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);

  const [modalPokemon, setModalPokemon] = useState<PokemonDetail | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Fetch paginated list OR fetch filtered by type
  useEffect(() => {
    let aborted = false;
    async function fetchList() {
      setLoadingList(true);
      setListError(null);

      try {
        if (selectedType) {
          const res = await fetch(`https://pokeapi.co/api/v2/type/${selectedType}`);
          if (!res.ok) throw new Error("Failed to load type data");
          const json = await res.json();
          const all: PokemonListItem[] = json.pokemon.map((p: any) => p.pokemon);
          setCount(all.length);
          const start = page * PAGE_LIMIT;
          setList(all.slice(start, start + PAGE_LIMIT));
        } else {
          const offset = page * PAGE_LIMIT;
          const res = await fetch(`https://pokeapi.co/api/v2/pokemon?limit=${PAGE_LIMIT}&offset=${offset}`);
          if (!res.ok) throw new Error("Failed to load pokemon list");
          const json = await res.json();
          setList(json.results);
          setCount(json.count);
        }
      } catch (err: any) {
        if (!aborted) setListError(err?.message || String(err));
      } finally {
        if (!aborted) setLoadingList(false);
      }
    }

    fetchList();
    return () => { aborted = true; };
  }, [page, selectedType]);

  // Fetch all types for filter dropdown
  useEffect(() => {
    let mounted = true;
    fetch("https://pokeapi.co/api/v2/type")
      .then(res => res.ok ? res.json() : Promise.reject("Failed to load types"))
      .then(json => {
        if (mounted) setTypes(json.results.map((r: any) => r.name));
      })
      .catch(() => {
        if (mounted) setTypes([]);
      });
    return () => { mounted = false; };
  }, []);

  // Fetch details for items on current page (to show sprites)
  useEffect(() => {
    let mounted = true;
    async function fetchDetailsForList() {
      const namesToFetch = list.filter(it => !detailsCache[it.name]).map(it => it.name);
      if (namesToFetch.length === 0) return;

      for (const name of namesToFetch) {
        if (!mounted) return;
        setLoadingDetails(prev => ({ ...prev, [name]: true }));
        try {
          const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${name}`);
          if (!res.ok) throw new Error("fetch detail failed");
          const json = await res.json();
          setDetailsCache(prev => ({ ...prev, [name]: json }));
        } catch {
          setDetailsCache(prev => ({ ...prev, [name]: null }));
        } finally {
          setLoadingDetails(prev => ({ ...prev, [name]: false }));
        }
      }
    }
    fetchDetailsForList();
    return () => { mounted = false; };
  }, [list]);

  // Favorites persist
  useEffect(() => {
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); } catch {}
  }, [favorites]);

  function toggleFavorite(name: string) {
    setFavorites(prev => prev.includes(name) ? prev.filter(p => p !== name) : [...prev, name]);
  }

  // Filtered list (search applied to current page)
  const displayed = useMemo(() => {
    if (!query) return list;
    return list.filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
  }, [list, query]);

  async function openModal(name: string) {
    setModalError(null);
    setModalLoading(true);
    setModalPokemon(null);
    try {
      let detail = detailsCache[name];
      if (!detail) {
        const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${name}`);
        if (!res.ok) throw new Error("Failed to load pokemon");
        detail = await res.json();
        setDetailsCache(prev => ({ ...prev, [name]: detail }));
      }

      // Fetch species to get flavor text and genus (optional)
      try {
        const sres = await fetch(`https://pokeapi.co/api/v2/pokemon-species/${name}`);
        if (sres.ok) {
          const sjson = await sres.json();
          const entry = sjson.flavor_text_entries?.find((e: any) => e.language?.name === 'en');
          const genusObj = sjson.genera?.find((g: any) => g.language?.name === 'en');
          (detail as any).flavor_text = entry ? (entry.flavor_text || null) : null;
          (detail as any).genus = genusObj ? genusObj.genus : null;
        }
      } catch (e) {
        // ignore species failure
      }

      setModalPokemon(detail as any);
    } catch (err: any) {
      setModalError(err?.message || String(err));
    } finally {
      setModalLoading(false);
    }
  }

  function closeModal() { setModalPokemon(null); setModalError(null); }

  const totalPages = Math.max(1, Math.ceil(count / PAGE_LIMIT));

  return (
    <div className="app-root">
      <header className="header">
        <h1 className="logo">Pokedex <span className="neo">Neo</span></h1>
        <div className="controls">
          <input className="search" placeholder="Search by name..." value={query} onChange={e => setQuery(e.target.value)} />
          <select className="type-select" value={selectedType ?? ""} onChange={e => { setPage(0); setSelectedType(e.target.value || null); }}>
            <option value="">All types</option>
            {types.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <button className="btn" onClick={() => { setSelectedType(null); setQuery(""); setPage(0); }}>Reset</button>
          <button className="theme-btn" onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '🌙' : '☀️'}</button>
        </div>
      </header>

      <main>
        <div className="meta">
          <div>Page {page + 1} / {totalPages} • Showing {displayed.length} items</div>
          <div>Favorites: {favorites.length}</div>
        </div>

        {loadingList ? (
          <div className="center">Loading pokémon list...</div>
        ) : listError ? (
          <div className="center error">Error: {listError}</div>
        ) : (
          <section className="grid">
            {displayed.map(p => {
              const detail = detailsCache[p.name];
              const sprite = detail?.sprites?.front_default ?? null;
              return (
                <article key={p.name} className="card" aria-label={p.name}>
                  <div className="card-top" onClick={() => openModal(p.name)}>
                    <div className="thumb">
                      {loadingDetails[p.name] ? <div className="skeleton" /> : (
                        sprite ? <img src={sprite} alt={p.name} /> : <div className="noimg">no image</div>
                      )}
                    </div>
                    <h3 className="capitalize">{p.name}</h3>
                  </div>
                  <div className="card-actions">
                    <button onClick={() => toggleFavorite(p.name)} className={favorites.includes(p.name) ? 'fav active' : 'fav'} aria-pressed={favorites.includes(p.name)}>
                      {favorites.includes(p.name) ? '★' : '☆'}
                    </button>
                    <button onClick={() => openModal(p.name)} className="btn small">Details</button>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <nav className="pagination" role="navigation" aria-label="Pagination">
          <button className="btn" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>Prev</button>
          <span className="page-indicator">Page {page + 1} / {totalPages}</span>
          <button className="btn" onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}>Next</button>
        </nav>
      </main>

      {/* Modal */}
      { (modalPokemon || modalLoading || modalError) && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="close" onClick={closeModal}>✕</button>
            {modalLoading ? <div className="center">Loading...</div> : modalError ? <div className="error">{modalError}</div> : modalPokemon && (
              <div className="modal-body">
                <div className="modal-header">
                  <h2 className="capitalize">{modalPokemon.name} <small>#{modalPokemon.id}</small></h2>
                  <img src={modalPokemon.sprites.front_default ?? ''} alt={modalPokemon.name} />
                </div>
                <div style={{marginTop:8,color:'var(--muted)'}}>
                  <em>{(modalPokemon as any).genus ? (modalPokemon as any).genus : ''}</em>
                </div>
                {(modalPokemon as any).flavor_text && (
                  <div style={{marginTop:12, color:'var(--muted)'}} className="flavor">{(modalPokemon as any).flavor_text.replace(/\n|\f/g, ' ')}</div>
                )}
                <div className="modal-row">
                  <div>
                    <h4>Types</h4>
                    <div className="chips">{modalPokemon.types.map(t => <span key={t.type.name} className="chip">{t.type.name}</span>)}</div>
                  </div>
                  <div>
                    <h4>Abilities</h4>
                    <ul>{modalPokemon.abilities.map(a => <li key={a.ability.name}>{a.ability.name}</li>)}</ul>
                  </div>
                </div>
                <div style={{marginTop:12}}>
                  <h4>Physical</h4>
                  <div>Height: <strong>{modalPokemon.height}</strong> decimetres</div>
                  <div>Weight: <strong>{modalPokemon.weight}</strong> hectograms</div>
                  <div>Base experience: <strong>{modalPokemon.base_experience ?? '—'}</strong></div>
                </div>
                <div style={{marginTop:12}}>
                  <h4>Stats</h4>
                  <ul>{modalPokemon.stats.map(s => <li key={s.stat.name}>{s.stat.name}: {s.base_stat}</li>)}</ul>
                </div>
                <div style={{marginTop:12}}>
                  <button onClick={() => toggleFavorite(modalPokemon.name)} className={favorites.includes(modalPokemon.name) ? 'fav active' : 'fav'}>
                    {favorites.includes(modalPokemon.name) ? '★ Unfavorite' : '☆ Favorite'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <style>{`
        :root{
          --bg: #0b1020;
          --panel: #0f1724;
          --muted: #9aa4b2;
          --accent: #7dd3fc;
          --card: linear-gradient(180deg, rgba(255,255,255,0.02), rgba(255,255,255,0.01));
          color-scheme: dark;
        }
        :root[data-theme='light']{
          --bg: #f7f7fb;
          --panel: #ffffff;
          --muted: #5b6b78;
          --accent: #0ea5e9;
          --card: linear-gradient(180deg, #fff, #f8fafc);
          color-scheme: light;
        }

        *{box-sizing:border-box}
        body{margin:0;background:var(--bg);font-family:Inter,system-ui,Arial;color:var(--accent);-webkit-font-smoothing:antialiased}
        .app-root{max-width:1100px;margin:20px auto;padding:16px}
        .header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
        .logo{margin:0;font-size:20px;color:var(--accent);display:flex;gap:8px;align-items:center}
        .neo{font-weight:700;color:var(--muted);font-size:14px;background:linear-gradient(90deg,var(--accent),#a78bfa);-webkit-background-clip:text;background-clip:text}
        .controls{display:flex;gap:8px;align-items:center}
        .search{padding:8px;border-radius:10px;border:1px solid rgba(255,255,255,0.04);background:transparent;color:var(--accent);min-width:160px}
        .type-select{padding:8px;border-radius:10px;border:1px solid rgba(255,255,255,0.04);background:transparent;color:var(--accent)}
        .btn{padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.06);background:transparent;color:var(--accent);cursor:pointer}
        .theme-btn{font-size:18px}
        .meta{display:flex;justify-content:space-between;margin-bottom:12px;color:var(--muted)}
        .center{text-align:center;padding:18px;color:var(--muted)}
        .error{color:#ff6b6b}
        .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px}
        .card{border:1px solid rgba(255,255,255,0.03);padding:12px;border-radius:12px;background:var(--card);display:flex;flex-direction:column;justify-content:space-between;transition:transform .25s ease, box-shadow .25s ease;cursor:default}
        .card:hover{transform:translateY(-6px) scale(1.02);box-shadow:0 8px 24px rgba(0,0,0,0.5)}
        .card-top{cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:8px}
        .thumb{height:96px;display:flex;align-items:center;justify-content:center}
        img{max-width:96px;transition:transform .35s ease}
        .card:hover img{transform:rotate(-8deg) scale(1.05)}
        .skeleton{width:64px;height:64px;background:linear-gradient(90deg,#111,#222);border-radius:8px;animation:pulse 1.2s infinite}
        @keyframes pulse{0%{opacity:0.6}50%{opacity:1}100%{opacity:0.6}}
        .card-actions{display:flex;justify-content:space-between;margin-top:8px;align-items:center}
        .fav{border:none;background:transparent;font-size:18px;color:var(--muted)}
        .fav.active{color:gold;transform:scale(1.15);transition:transform .15s}
        .pagination{display:flex;justify-content:center;align-items:center;gap:12px;margin-top:16px;color:var(--muted)}

        /* Modal */
        .modal-backdrop{position:fixed;inset:0;background:linear-gradient(180deg, rgba(0,0,0,0.6), rgba(0,0,0,0.7));display:flex;align-items:center;justify-content:center;padding:16px;animation:fadeIn .18s ease}
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        .modal{background:var(--panel);padding:18px;border-radius:12px;max-width:720px;width:100%;position:relative;border:1px solid rgba(255,255,255,0.03);box-shadow:0 20px 50px rgba(2,6,23,0.8);transform:translateY(8px);animation:pop .18s ease}
        @keyframes pop{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
        .close{position:absolute;right:12px;top:12px;border:none;background:transparent;font-size:20px;color:var(--muted);cursor:pointer}
        .modal-row{display:flex;gap:24px;margin-top:12px}
        .chip{display:inline-block;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.03);margin-right:6px;color:var(--muted)}
        .modal-header{display:flex;align-items:center;gap:16px}
        .modal-header img{width:96px;height:96px}

        @media(max-width:600px){
          .modal-row{flex-direction:column}
          .grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
        }
      `}</style>
    </div>
  );
}
