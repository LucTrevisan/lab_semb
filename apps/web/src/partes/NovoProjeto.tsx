import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { useAvisar } from '../dados/contexto.tsx';

export function NovoProjeto() {
  const [nome, setNome] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const navegar = useNavigate();
  const avisar = useAvisar();
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    setOcupado(true);
    try { navegar(`/projetos/${(await api.criar(nome)).id}`); }
    catch (erro) { avisar({ texto: mensagem(erro), erro: true }); setOcupado(false); }
  }
  return (
    <form onSubmit={criar} className="flex flex-wrap items-end gap-2">
      <label className="min-w-56 flex-1 font-medium">Nome do novo projeto
        <input className="campo mt-1 font-normal" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required placeholder="Ex.: Irrigação da horta" />
      </label>
      <button className="botao botao-principal" disabled={ocupado}><Plus size={18} aria-hidden />Criar projeto</button>
    </form>
  );
}
