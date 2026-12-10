import { ClipboardList } from 'lucide-react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { CandidateLayout, SiteLayout } from './components/site'
import { AllotmentDecisionPage } from './pages/candidate/AllotmentDecision'
import { Choices } from './pages/candidate/Choices'
import { Dashboard } from './pages/candidate/Dashboard'
import { History } from './pages/candidate/History'
import { Letter } from './pages/candidate/Letter'
import { CandidateLogin } from './pages/candidate/Login'
import { Allotment } from './pages/public/Allotment'
import { CollegeDetail } from './pages/public/CollegeDetail'
import { Colleges } from './pages/public/Colleges'
import { Cutoffs } from './pages/public/Cutoffs'
import { Faq } from './pages/public/Faq'
import { Home } from './pages/public/Home'
import { HowItWorks } from './pages/public/HowItWorks'
import { Schedule } from './pages/public/Schedule'
import { SeatMatrix } from './pages/public/SeatMatrix'
import { Simulator } from './pages/public/Simulator'
import { Status } from './pages/public/Status'

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<Home />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="colleges" element={<Colleges />} />
        <Route path="colleges/:collegeId" element={<CollegeDetail />} />
        <Route path="seat-matrix" element={<SeatMatrix />} />
        <Route path="cutoffs" element={<Cutoffs />} />
        <Route path="allotment" element={<Allotment />} />
        <Route path="how-it-works" element={<HowItWorks />} />
        <Route path="how-it-works/simulator" element={<Simulator />} />
        <Route path="faq" element={<Faq />} />
        <Route path="status" element={<Status />} />
        <Route path="candidate/login" element={<CandidateLogin />} />
        <Route path="candidate" element={<CandidateLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="choices" element={<Choices />} />
          <Route path="choices/:roundId" element={<Choices />} />
          <Route path="allotment" element={<AllotmentDecisionPage />} />
          <Route path="allotment/:roundId" element={<AllotmentDecisionPage />} />
          <Route path="letter" element={<Letter />} />
          <Route path="history" element={<History />} />
        </Route>
        {/* Addresses from the earlier build. */}
        <Route path="seat-pools" element={<Navigate to="/seat-matrix" replace />} />
        <Route path="student/*" element={<Navigate to="/candidate" replace />} />
        <Route path="admin/*" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-20">
      <ClipboardList className="size-6 text-ink-3" aria-hidden />
      <h1 className="mt-3 text-xl font-bold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-2">The page may have moved, or the link was mistyped.</p>
      <Link to="/" className="link mt-4 inline-block text-sm">Back to the home page</Link>
    </div>
  )
}
