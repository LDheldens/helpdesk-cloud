import type { ReactNode } from 'react';
import { CheckIcon } from './Icons';

/** Split-screen layout for the public pages: product panel on the left, form on the right. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <div className="auth-logo">
          <span className="brand-mark">H</span>
          <span>HelpDesk Cloud</span>
        </div>
        <div>
          <h2>Soporte organizado como un equipo de producto.</h2>
          <p>Proyectos con su propio tablero, colaboradores con roles y un SLA que no se pierde de vista.</p>
          <ul className="auth-points">
            {['Tableros por proyecto al estilo Trello', 'Colaboradores con roles editor y lector', 'SLA, comentarios y adjuntos en cada tarjeta'].map((item) => (
              <li key={item}>
                <span className="dot">
                  <CheckIcon size={13} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <span className="auth-foot">Diseñado para ejecutarse en Docker y desplegarse en Azure.</span>
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  );
}
