import { useEffect, useState } from 'react';

const texto = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));
/** Medida em milímetros, com vírgula. O valor só muda quando o número é válido; fora do limite, volta ao anterior ao sair. */
export function CampoNumero({ rotulo, valor, min, max, vazio, unidade = 'mm', aoMudar }: { rotulo: string; valor: number | null; min: number; max: number; /** Texto do campo vazio, quando ele pode ficar assim. */ vazio?: string; unidade?: string; aoMudar: (v: number | null) => void }) {
  const [t, setT] = useState(texto(valor)), [erro, setErro] = useState(false);
  useEffect(() => { setT(texto(valor)); setErro(false); }, [valor]);
  function confirmar() {
    if (!t.trim() && vazio !== undefined) { if (valor !== null) aoMudar(null); setErro(false); return; }
    const n = Number(t.replace(',', '.'));
    if (!t.trim() || !Number.isFinite(n) || n < min || n > max) { setErro(true); setT(texto(valor)); return; }
    setErro(false);
    if (n !== valor) aoMudar(n); else setT(texto(valor));
  }
  return (
    <label className="block font-medium">{rotulo}
      <span className="mt-1 flex items-center gap-2">
        <input inputMode="decimal" className="campo font-normal" value={t} placeholder={vazio} aria-invalid={erro} onChange={(e) => setT(e.target.value)} onBlur={confirmar} onKeyDown={(e) => { if (e.key === 'Enter') confirmar(); }} />
        <span className="font-normal text-grafite">{unidade}</span>
      </span>
      {erro && <span role="alert" className="block text-sm font-normal text-fio-positivo">Use um valor de {texto(min)} a {texto(max)}.</span>}
    </label>
  );
}
