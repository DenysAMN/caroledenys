import { CONFIRM_PIX_MIGRATION } from "@/lib/admin-management-rules";

export default function AdminConfirmPixNotice() {
  return <aside className="admin-management-notice" role="status">
    <h2>Ativar “Confirmar PIX recebido”</h2>
    <p>Para confirmar um PIX sem o comprovante do convidado, o banco precisa de uma atualização. O resto do painel continua funcionando.</p>
    <p>Abra o <a href="https://supabase.com/dashboard/project/fmkgkpsxzmgnhnsnspdp/sql/new" target="_blank" rel="noopener noreferrer">SQL Editor do Supabase</a> e execute o <a href={`https://github.com/DenysAMN/caroledenys/blob/main/supabase/migrations/${CONFIRM_PIX_MIGRATION}`} target="_blank" rel="noopener noreferrer">arquivo de atualização</a>. Depois, atualize esta página.</p>
  </aside>;
}
