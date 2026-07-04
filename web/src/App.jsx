import { BrowserRouter, Routes, Route } from 'react-router-dom'
import AuthPage from './components/AuthPage'
import AdminDashboard from './components/AdminDashboard'
import JoinRoom from './components/JoinRoom'
import RoomQuiz from './components/RoomQuiz'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AuthPage />} />
        <Route path="/admin" element={<AdminDashboard />} />
  <Route path="/join" element={<JoinRoom />} />
  <Route path="/room/:roomId" element={<RoomQuiz />} />
        {/** Fallback: render JoinRoom for any unknown route to avoid prod routing mismatches */}
        <Route path="*" element={<JoinRoom />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App