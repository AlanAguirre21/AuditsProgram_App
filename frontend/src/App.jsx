import { useAuth } from './auth/useAuth.js';
import Otto from './components/Otto.jsx';
import AppRouter from './routes/AppRouter.jsx';

export default function App() {
  const { user } = useAuth();
  return (
    <>
      <AppRouter />
      {/* OTTO only for signed-in users: its tour depends on the roles and its log needs a session. */}
      {user && <Otto key={user._id} roles={user.roles ?? []} />}
    </>
  );
}
