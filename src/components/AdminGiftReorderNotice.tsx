import { GIFT_REORDER_MIGRATION } from "@/lib/gift-order";

export default function AdminGiftReorderNotice() {
  return <aside className="admin-management-notice" role="status">
    <h2>Ativar “Ordenar presentes”</h2>
    <p>Para arrastar os presentes e escolher a ordem no site, o banco precisa de uma atualização. O resto do painel continua funcionando.</p>
    <p>Abra o <a href="https://supabase.com/dashboard/project/fmkgkpsxzmgnhnsnspdp/sql/new" target="_blank" rel="noopener noreferrer">SQL Editor do Supabase</a> e execute o <a href={`https://github.com/DenysAMN/caroledenys/blob/main/supabase/migrations/${GIFT_REORDER_MIGRATION}`} target="_blank" rel="noopener noreferrer">arquivo de atualização</a>. Depois, atualize esta página.</p>
  </aside>;
}
