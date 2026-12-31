import React, { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import { Button } from '../components/ui/Button';

export const hqSections = {
  cribs: 'Crib management', signals: 'Growth Intelligence', plays: 'Growth Plays', campaigns: 'Campaigns',
  drafts: 'Content Studio', performance: 'Performance reports', referrals: 'Referrals', support: 'Player support',
  settings: 'HQ settings', health: 'System health',
};
export type HqSection = keyof typeof hqSections;
type Field = { key: string; type: string; required: boolean; options?: string[]; defaultValue?: unknown };
type Row = Record<string, any>;
const columns: Record<HqSection, string[]> = {
  cribs: ['cribName','stakeTier','featured','growthPriority','status'], signals: ['title','signalType','confidence','status'],
  plays: ['title','finalScore','urgency','status'], campaigns: ['campaignName','campaignType','priority','status'],
  drafts: ['title','channel','format','status'], performance: ['learning','metric','value','channel'],
  referrals: ['code','ownerUserId','status'], support: ['title','userId','severity','status'],
  settings: ['key','value'], health: ['component','status'],
};
const label = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const display = (value: any): string => value == null ? '' : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
const inputClass = 'w-full rounded-lg border border-white/20 bg-[#111710] px-3 py-2 text-white';
const errorText = (err: any) => err.response?.data?.message || err.message || 'Request failed.';

export function HqOperations({ section, revision }: { section: HqSection; revision: number }) {
  const path = '/admin/hq/' + section;
  const [rows,setRows] = useState<Row[]>([]);
  const [fields,setFields] = useState<Field[]>([]);
  const [query,setQuery] = useState('');
  const [sort,setSort] = useState({ key: '', descending: false });
  const [editing,setEditing] = useState<Row | null>(null);
  const [values,setValues] = useState<Record<string,string>>({});
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const {data} = await client.get(path);
      setRows(section === 'health' ? data : data.rows);
      setFields(data.form || []);
    } catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  },[path,section]);
  useEffect(() => { void load(); }, [load,revision]);
  const edit = (row: Row) => {
    setEditing(row);
    setValues(Object.fromEntries(fields.map(f => [f.key, display(row[f.key] ?? f.defaultValue)])));
  };
  const action = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); setEditing(null); await load(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!editing) return;
    await action(async () => {
      const data: Row = {};
      for (const f of fields) {
        const v = values[f.key];
        if (!v && !editing._id) continue;
        if (editing._id && v === display(editing[f.key] ?? f.defaultValue)) continue;
        data[f.key] = !v ? null : f.type === 'Boolean' ? v === 'true' : f.type === 'Number' ? Number(v)
          : ['Mixed','Array'].includes(f.type) ? JSON.parse(v) : v;
      }
      if (editing._id) await client.patch(path + '/' + editing._id, data);
      else await client.post(path, data);
    });
  };
  const visible = rows.filter(r => display(r).toLowerCase().includes(query.toLowerCase()));
  if (sort.key) visible.sort((a,b) => display(a[sort.key]).localeCompare(display(b[sort.key]), undefined, {numeric:true}) * (sort.descending ? -1 : 1));
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <input className={inputClass + ' max-w-xs'} aria-label="Search records" placeholder="Search records" value={query} onChange={e => setQuery(e.target.value)} />
      {fields.length > 0 && section !== 'plays' && <Button disabled={busy} onClick={() => edit({})}>Create record</Button>}
      {section === 'signals' && <Button disabled={busy} onClick={() => void action(() => client.post(path + '/run'))}>Generate Growth Plays</Button>}
    </div>
    {error && <p role="alert" className="text-amber-200">{error}</p>}
    {loading ? <p role="status">Loading records…</p> : !visible.length ? <p>{error ? 'Records unavailable.' : query ? 'No matching records.' : 'No records yet.'}</p> :
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{columns[section].map(key =>
      <th key={key} className="p-2" aria-sort={sort.key === key ? sort.descending ? 'descending' : 'ascending' : 'none'}>
        <button onClick={() => setSort({key,descending:sort.key === key && !sort.descending})}>{label(key)} ↕</button></th>)}<th /></tr></thead>
      <tbody>{visible.map(r => <tr key={r._id || r.component} className="border-t border-white/10">
        {columns[section].map(key => <td className="p-2" key={key}>{display(r[key]) || '—'}</td>)}
        <td>{fields.length > 0 && <button className="text-amber-200" disabled={busy} onClick={() => edit(r)}>Open</button>}</td>
      </tr>)}</tbody></table></div>}
    {editing && <form className="space-y-4 rounded-2xl border border-amber-300/20 bg-black/40 p-4" onSubmit={e => { e.preventDefault(); void save(); }}>
      <h3 className="text-lg">{editing._id ? 'Edit record' : 'New record'}</h3>
      {section === 'plays' && <div><p>{editing.title} · Score {editing.finalScore}</p><p>{editing.whyItMatters}</p>
        <pre className="whitespace-pre-wrap">{display(editing.whyThis)}</pre>
        <Button type="button" disabled={busy} onClick={() => void action(() => client.post(path + '/' + editing._id + '/draft'))}>Build content draft</Button></div>}
      {section === 'drafts' && <p>Published status records an internal publishing decision.</p>}
      <div className="grid gap-4 sm:grid-cols-2">{fields.map(f => {
        const options = f.type === 'Boolean' ? ['true','false'] : f.options;
        const props = { className:inputClass, required:f.required, value:values[f.key] || '',
          onChange:(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues({...values,[f.key]:e.target.value}) };
        return <label key={f.key}>{label(f.key)}{f.required ? ' *' : ''}
          {options?.length ? <select {...props}><option value="">Select…</option>{options.map(o => <option key={o}>{o}</option>)}</select> :
          ['Mixed','Array'].includes(f.type) ? <textarea {...props} placeholder={f.type === 'Array' ? 'JSON array' : 'JSON value'} /> :
          <input {...props} type={f.type === 'Number' ? 'number' : 'text'} step="any" placeholder={f.type === 'Date' ? 'YYYY-MM-DDTHH:mm:ssZ' : undefined}/>}</label>;
      })}</div>
      <div className="flex gap-3"><Button disabled={busy} type="submit">Save</Button>
        <Button disabled={busy} type="button" variant="secondary" onClick={() => setEditing(null)}>Close</Button></div>
    </form>}
  </section>;
}

function useHqRecord(path: string, revision: number) {
  const [data, setData] = useState<Row | null>(null);
  const [message, setMessage] = useState('Loading…');
  useEffect(() => {
    let active = true;
    setData(null); setMessage('Loading…');
    client.get('/admin/hq/' + path).then(result => {
      if (active) setData(result.data);
    }).catch(error => { if (active) setMessage(errorText(error)); });
    return () => { active = false; };
  }, [path, revision]);
  return { data, message };
}

export function HqSummary({revision, open}: {revision:number; open:(section:HqSection) => void}) {
  const {data,message} = useHqRecord('summary',revision);
  if (!data) return <p role="status">{message}</p>;
  return <article className="rounded-2xl border border-amber-300/20 bg-[#111710] p-4">
    <h3 className="text-xl rt-page-title">Growth recommendations</h3>
    <div className="my-3 flex flex-wrap gap-4"><button onClick={() => open('support')}>{data.openSupport} open support issues</button>
      <button onClick={() => open('campaigns')}>{data.activeCampaigns} active campaigns</button>
      <a href="/admin/events">{data.events} live RTC events</a></div>
    {data.plays.length ? data.plays.map((p:Row) => <button className="block py-2 text-left" key={p._id} onClick={() => open('plays')}>
      <strong>{p.finalScore} · {p.title}</strong> {p.recommendedAction}</button>) : <p>No open Growth Plays.</p>}
  </article>;
}

export function PlayerCrm({id}: {id:string}) {
  const [revision, setRevision] = useState(0);
  const {data,message} = useHqRecord('players/' + id + '/stats',revision);
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  if (!data) return <p role="status">{message}</p>;
  return <form className="space-y-3 rounded-xl border border-white/10 p-3" onSubmit={async e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const tags = String(form.get('tags')).split(',').map(t => t.trim()).filter(Boolean);
    setBusy(true);
    try { await client.patch('/admin/hq/players/' + id + '/crm',{ ...(note.trim() ? { note } : {}),tags,contentSafe:form.has('contentSafe') });
      setNote(''); setError(''); setRevision(r => r+1);
    } catch(err) { setError(errorText(err)); } finally { setBusy(false); }
  }}>
    <h3>Player CRM</h3><p>{data.played} completed hands · {data.wins} wins · {data.reems} Reems</p>
    <label className="block">Player tags (comma-separated)<input className={inputClass} name="tags" defaultValue={(data.tags || []).join(', ')} /></label>
    <label className="block"><input name="contentSafe" type="checkbox" defaultChecked={data.contentSafe} /> Cleared for content</label>
    <p>Risk flags: {(data.riskFlags || []).join(', ') || 'None'}</p>
    <ul>{(data.adminNotes || []).map((n:string,i:number) => <li key={i}>{n}</li>)}</ul>
    <label className="block">Add internal note<textarea className={inputClass} value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}<Button type="submit" disabled={busy}>Save player CRM</Button>
  </form>;
}
