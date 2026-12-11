import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ottoApi } from '../api/otto.api.js';
import { FAQS, routeForOtto, SINONIMOS, tourPara } from '../content/ayuda.js';

const CLAVE_VISTO = 'otto:visto';

/**
 * OTTO, the help robot (public/vendor/faq-bot.js → window.FaqBot). Mounted once inside the router,
 * only for signed-in users. navigate/route live in refs so changing pages does not recreate the robot;
 * it is recreated only when the user's roles change (the tour depends on them).
 */
export default function Otto({ roles }) {
  const [primeraVez] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_VISTO) === null;
    } catch {
      return false;
    }
  });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navRef = useRef(navigate);
  const rutaRef = useRef(routeForOtto(pathname));
  useEffect(() => {
    navRef.current = navigate;
    rutaRef.current = routeForOtto(pathname);
  }, [navigate, pathname]);

  const rolesKey = [...roles].sort().join(',');

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE_VISTO, 'si');
    } catch {
      /* storage unavailable */
    }
    const bot = window.FaqBot?.init({
      greeting: '¡Hola! Soy OTTO. Puedo explicarte esta pantalla, darte un recorrido por la app o responder tus dudas.',
      intro: 'Elige una opción:',
      faqs: FAQS,
      tour: tourPara(rolesKey.split(',')),
      synonyms: SINONIMOS,
      onUnanswered: (pregunta) => ottoApi.logQuestion(pregunta).catch(() => {}),
      navigate: (ruta) => {
        if (!ruta.includes(':id')) return navRef.current(ruta);
        // A detail page has no fixed URL: open the first one linked from the current page
        // (in the full tour, the Programa anual matrix comes right before). With none, stay here.
        const prefix = ruta.split(':id')[0];
        const link = document.querySelector(`main a[href^="${prefix}"]`);
        if (link) navRef.current(link.getAttribute('href'));
      },
      getRoute: () => rutaRef.current,
      openOnLoad: primeraVez,
      openDelay: 900,
      ui: '#0057b7',
      accent: '#1b2f5e',
      eyes: '#a9d4ff',
    });
    return () => bot?.destroy();
  }, [primeraVez, rolesKey]);

  return null;
}
