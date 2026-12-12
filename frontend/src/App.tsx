import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ActiveContextProvider } from './context/ActiveContext'
import { InvitationsInboxProvider } from './context/InvitationsInboxContext'
import { WizardProvider } from './context/WizardContext'
import './App.css'
import Header from './Components/Header'
import Hero from './Components/Hero'
import Work from './Components/Work'
import Choose from './Components/Choose'
import PopularStorage from './Components/PopularStorage'
import Testimonial from './Components/Testimonial'
import Footer from './Components/Footer'
import Login from './Components/login'
import Register from './Components/Register'
import PreguntaInicio2 from './Pages/Components/PreguntaInicio2'
import PreguntaInicio3 from './Pages/Components/PreguntaInicio3'
import NewPassword from "./Pages/NewPassword";

import PreguntaInicio4 from './Pages/Components/PreguntaInicio4'
import PreguntaInicio5 from './Pages/Components/PreguntaInicio5'
import PreguntaInicio6 from './Pages/Components/PreguntaInicio6'
import PreguntaInicio7 from './Pages/Components/PreguntaInicio7'
import VerifyCode from './Components/VerifyCode'
import ResetPassword from './Pages/ResetPassword'
import Decision from './Components/Decision'
import BodegasAdmin from "./Dashboard/BodegasAdmin";
import BodegasArrendador from "./Dashboard/BodegasArrendador";
import EditarBodega from "./Dashboard/EditarBodega";
import Layout from './Dashboard/Layout';
import Mensajes from './Dashboard/Mensajes'
import Solicitudes from './Dashboard/Solicitudes'
import Calendario from './Dashboard/Calendario'
import Settings from './Dashboard/Settings'
import PreguntaInicio1 from './Pages/Components/PreguntaInicio1'
import Cancellation from './Components/Cancellation'
import LeodegaUI from './Components/LeodegaUI'
import Report from './Components/Report'
import Storage from './Dashboard/Tendant/Storage'
import Status from './Components/Status'
import Resolution from './Components/Resolution'
import Consulta from './Components/Consulta'
import Detalles from './Dashboard/Detalles'
import Reportes from './Dashboard/Reportes'
import UsuariosAdmin from './Dashboard/UsuariosAdmin'
import ModeracionAdmin from './Dashboard/Moderacion/ModeracionAdmin'
import ResumenAdmin from './Dashboard/Resumen/ResumenAdmin'
import GestorReservas from './Dashboard/GestorReservas/GestorReservas'
import { Outlet } from 'react-router-dom'
import Protected from './Routes/Protected'
import Role from './Routes/Role'
import PagePrincipal from './Dashboard/Tendant/PagePrincipal'
import CalendarioTendant from './Dashboard/Tendant/CalendarioTendant'
import MisReservas from './Dashboard/Tendant/MisReservas'
import MisReportes from './Dashboard/Tendant/MisReportes'
import CrearOrganizacion from './Dashboard/Tendant/CrearOrganizacion'
import BilleteraOrganizacion from './Dashboard/Tendant/BilleteraOrganizacion'
import MiembrosOrganizacion from './Dashboard/Tendant/MiembrosOrganizacion'
import PanelOrganizacion from './Dashboard/Tendant/PanelOrganizacion'
import MisInvitaciones from './Dashboard/Tendant/MisInvitaciones'

function App() {
  return (
    <AuthProvider>
    <ActiveContextProvider>
    <InvitationsInboxProvider>
    <Router>
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="/verifyCode" element={<VerifyCode />} />
        <Route path="/login" element={<Login />} />
        {/* Wizard routes share a single WizardProvider instance so File objects
            (photos, permit) survive step navigation without serialization. */}
        <Route element={<WizardProvider><Outlet /></WizardProvider>}>
          <Route path="/preguntainicio1" element={<PreguntaInicio1 />} />
          <Route path="/preguntainicio2" element={<PreguntaInicio2 />} />
          <Route path="/preguntainicio3" element={<PreguntaInicio3 />} />
          <Route path="/preguntainicio4" element={<PreguntaInicio4 />} />
          <Route path="/preguntainicio5" element={<PreguntaInicio5 />} />
          <Route path="/preguntainicio6" element={<PreguntaInicio6 />} />
          <Route path="/preguntainicio7" element={<PreguntaInicio7 />} />
        </Route>
        <Route path="/decision" element={<Decision />} />
        <Route path="/resetpassword" element={<ResetPassword />} />
        <Route path="/reset-password" element={<NewPassword />} />
        <Route element={<Protected />}>
          <Route element={<Layout />}>
            {/* ROLES PROTEGIDOS */}
            <Route element={<Role allowed={["landlord"]} />}>
              <Route path="/arrendador/bodegas" element={<BodegasArrendador />} />
              <Route path="/arrendador/bodegas/:id/editar" element={<EditarBodega />} />
              <Route path="/arrendador/leodega/:id" element={<LeodegaUI />}
              />
            </Route>
            <Route element={<Role allowed={["admin"]} />}>
              <Route path="/admin/resumen" element={<ResumenAdmin />} />
              <Route path="/admin/bodegas" element={<BodegasAdmin />} />
              <Route path="/admin/solicitudes" element={<Solicitudes />} />
              <Route path="/admin/usuarios" element={<UsuariosAdmin />} />
              <Route path="/admin/moderacion" element={<ModeracionAdmin />} />

            </Route>

            <Route element={<Role allowed={["admin", "landlord"]} />}>
              
              <Route path="/admin/mensajes" element={<Mensajes />} />
              <Route path="/admin/settings" element={<Settings />} />
              <Route path="/admin/calendario" element={<Calendario />} />
              
              <Route path="/arrendador/mensajes" element={<Mensajes />} />
              <Route path="/arrendador/solicitudes" element={<GestorReservas />} />
              <Route path="/arrendador/settings" element={<Settings />} />
              <Route path="/arrendador/calendario" element={<Calendario />} />
            </Route>


          </Route>
        </Route>

        <Route path="/leodega/:id" element={<LeodegaUI />} />
        <Route path="/reportIncident/:id" element={<Report />} />
        <Route path="/cancellation" element={<Cancellation />} />
        <Route path="/storage" element={<Storage />} />
        <Route path="/  " element={<Status />} />
        <Route path="/resolution" element={<Resolution />} />
        <Route path="/consulta" element={<Consulta />} />
        <Route path="/detalles/:id" element={<Detalles />} />
        <Route path="/reportes" element={<Reportes />} />
        <Route path="/" element={
          <>
            <Header />
            <Hero />
            <Work />
            <Choose />
            <PopularStorage />
            <Testimonial />
            <Footer />
          </>
        } />
        {/* sdd/tenant-reservations-screen: all four /arrendatario/* routes
            require a session (spec "Modified -- tenant route auth guard").
            Not nested under <Layout/> -- tenant screens render their own
            <HeaderTendant/> -- and no <Role> gate (its type has no
            "tenant" case). */}
        <Route element={<Protected />}>
          <Route path="/arrendatario/dashboard" element={<PagePrincipal />} />
          <Route path="/arrendatario/mensajes" element={<Mensajes tenantLayout />} />
          {/* HUC-04: "Mis consultas" -- the same chat, starting on the inquiry threads. */}
          <Route path="/arrendatario/consultas" element={<Mensajes tenantLayout inquiriesOnly />} />
          <Route path="/arrendatario/calendario" element={<CalendarioTendant />} />
          <Route path="/arrendatario/mis-reservas" element={<MisReservas />} />
          {/* HUC-08 S2: the client's reports and their state. */}
          <Route path="/arrendatario/reportes" element={<MisReportes />} />
          <Route path="/mi-cuenta/crear-organizacion" element={<CrearOrganizacion />} />
          <Route path="/mi-cuenta/invitaciones" element={<MisInvitaciones />} />
          <Route path="/organizacion/billetera" element={<BilleteraOrganizacion />} />
          <Route path="/organizacion/miembros" element={<MiembrosOrganizacion />} />
          <Route path="/organizacion/panel" element={<PanelOrganizacion />} />
        </Route>
      </Routes>
    </Router>
    </InvitationsInboxProvider>
    </ActiveContextProvider>
    </AuthProvider>
  )
}

export default App
