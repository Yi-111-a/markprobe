export default async function ReportPage({params}:{params:Promise<{id:string}>}){
  const {id}=await params; const api=process.env.MARKPROBE_API_URL||'http://127.0.0.1:4818';
  const response=await fetch(`${api}/v1/reports/${encodeURIComponent(id)}`,{cache:'no-store'});
  if(!response.ok)return <main className="wrap"><section className="hero"><h1>REPORT<br/>NOT FOUND</h1></section></main>;
  const report=await response.json();
  return <main className="wrap"><section className="hero"><small className="mono">MARKPROBE REPORT</small><h1>{report.summary.headline}</h1><p>{report.summary.explanation}</p></section><section className="panel result"><div className="meta"><span>{report.input.name}</span><span>{report.input.sha256}</span></div>{report.evidence.map((item:any)=><article className="evidence" key={item.id}><div className="evidence-top"><span>{item.evidenceClass}</span><span className={item.status}>{item.status}</span></div><h3>{item.title}</h3><p>{item.explanation}</p></article>)}</section></main>;
}
