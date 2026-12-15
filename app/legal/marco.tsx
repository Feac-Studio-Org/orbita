import Link from 'next/link';
import './legal.css';

export function Marco({ children }: { children: React.ReactNode }) {
  return (
    <main className="lg">
      <header className="lg-nav"><Link href="/" className="lg-brand"><img src="/logo.png" alt="" /><b>Órbita</b></Link><Link href="/login">Entrar</Link></header>
      <article className="lg-body">{children}</article>
    </main>
  );
}
