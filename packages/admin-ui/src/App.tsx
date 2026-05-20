import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import SendLog from './pages/SendLog';
import SendDetail from './pages/SendDetail';
import Events from './pages/Events';
import Preferences from './pages/Preferences';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/traces" element={<SendLog />} />
        <Route path="/traces/:id" element={<SendDetail />} />
        <Route path="/logs" element={<SendLog />} />
        <Route path="/logs/:id" element={<SendDetail />} />
        <Route path="/events" element={<Events />} />
        <Route path="/preferences" element={<Preferences />} />
      </Route>
    </Routes>
  );
}
