import { ArrowLeftRight, BookOpen, ClipboardList, FlaskConical, Gauge, History, Home, Layers, ListOrdered, Scale, ScrollText, Users } from 'lucide-react'
import { Link, Route, Routes } from 'react-router-dom'
import { PortalLayout, PublicLayout, type NavItem } from './components/layout'
import { Login } from './pages/Login'
import { AdminCatalogue } from './pages/admin/Catalogue'
import { Audit } from './pages/admin/Audit'
import { Orchestration } from './pages/admin/Orchestration'
import { Reconciliation } from './pages/admin/Reconciliation'
import { AdminRounds } from './pages/admin/Rounds'
import { Seats } from './pages/admin/Seats'
import { Simulator } from './pages/admin/Simulator'
import { AdminStudents } from './pages/admin/Students'
import { CollegeDetail } from './pages/public/CollegeDetail'
import { Colleges } from './pages/public/Colleges'
import { Overview } from './pages/public/Overview'
import { SeatPools } from './pages/public/SeatPools'
import { Allocations } from './pages/student/Allocations'
import { Preferences } from './pages/student/Preferences'
import { Result } from './pages/student/Result'
import { StudentHome } from './pages/student/StudentHome'

const icon = 'size-4'

const studentNav: NavItem[] = [
  { to: '/student', label: 'My rounds', icon: <Home className={icon} />, end: true },
  { to: '/student/allocations', label: 'Allocation history', icon: <History className={icon} /> },
  { to: '/seat-pools', label: 'Seat pools', icon: <Layers className={icon} /> },
]

const adminNav: NavItem[] = [
  { to: '/admin', label: 'Rounds', icon: <ListOrdered className={icon} />, end: true },
  { to: '/admin/orchestration', label: 'Orchestration', icon: <Gauge className={icon} /> },
  { to: '/admin/seats', label: 'Release & upgrade', icon: <ArrowLeftRight className={icon} /> },
  { to: '/admin/students', label: 'Students', icon: <Users className={icon} /> },
  { to: '/admin/catalogue', label: 'Catalogue', icon: <BookOpen className={icon} /> },
  { to: '/admin/simulator', label: 'Simulator', icon: <FlaskConical className={icon} /> },
  { to: '/admin/reconciliation', label: 'Reconciliation', icon: <Scale className={icon} /> },
  { to: '/admin/audit', label: 'Audit log', icon: <ScrollText className={icon} /> },
]

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Overview />} />
        <Route path="colleges" element={<Colleges />} />
        <Route path="colleges/:collegeId" element={<CollegeDetail />} />
        <Route path="seat-pools" element={<SeatPools />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="student/login" element={<Login portal="student" />} />
      <Route path="admin/login" element={<Login portal="admin" />} />
      <Route path="student" element={<PortalLayout portal="student" nav={studentNav} />}>
        <Route index element={<StudentHome />} />
        <Route path="rounds/:roundId/preferences" element={<Preferences />} />
        <Route path="rounds/:roundId/result" element={<Result />} />
        <Route path="allocations" element={<Allocations />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="admin" element={<PortalLayout portal="admin" nav={adminNav} />}>
        <Route index element={<AdminRounds />} />
        <Route path="orchestration" element={<Orchestration />} />
        <Route path="seats" element={<Seats />} />
        <Route path="students" element={<AdminStudents />} />
        <Route path="catalogue" element={<AdminCatalogue />} />
        <Route path="simulator" element={<Simulator />} />
        <Route path="reconciliation" element={<Reconciliation />} />
        <Route path="audit" element={<Audit />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-20">
      <ClipboardList className="size-6 text-ink-3" aria-hidden />
      <h1 className="mt-3 text-xl font-bold">No form at this address</h1>
      <p className="mt-2 text-sm text-ink-2">The page may have moved, or the link was mistyped.</p>
      <Link to="/" className="link mt-4 inline-block text-sm">Back to the overview</Link>
    </div>
  )
}
