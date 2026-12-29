import { Link } from 'react-router-dom';

/** `tour` marks the title block (`data-tour={tour}`) and the actions (`${tour}-acciones`) for OTTO's guided tour. */
export default function PageHeader({ title, subtitle, actions, back, tour }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0" data-tour={tour}>
        {back && (
          <Link to={back.to} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold text-text sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {actions && (
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-tour={tour ? `${tour}-acciones` : undefined}>
          {actions}
        </div>
      )}
    </div>
  );
}
