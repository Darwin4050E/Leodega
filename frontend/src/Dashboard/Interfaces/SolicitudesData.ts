
export interface Cliente {
    nombre: string;
    estado: string;
    avatar: string;
    email: string;
    telefono: string;
}

export interface DetallesReserva {
    bodega: string;
    ubicacion: string;
    area: string;
    duracion: string;
    inicio: string;
    fin: string;
}

export interface InformacionFinanciera {
    arriendoMensual: string;
    deposito: string;
    totalEstimado: string;
}

export interface SolicitudDetallada {
    id: number;
    titulo: string;
    tiempo: string;
    estado: string;
    cliente: Cliente;
    detallesReserva: DetallesReserva;
    informacionFinanciera: InformacionFinanciera;
}


export interface Solicitud {
    id: number;
    nombre: string;
    email?: string;
    direccion: string;
    fecha: string;
    tipo: string;
    // HUA-04: the ERS states (see reportEstado.ts).
    estado: 'Pendiente' | 'En revisión' | 'Completada' | 'Rechazada';
    /** HUC-08: "REP-000012". */
    caso?: string;
}

export interface ReporteDetalle {
  id: number;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  report_type: string;
  status: string;
  cancelation_reason?: string | null;
  created_at: string;
  /** HUC-08: "REP-000012". */
  case_number?: string;
  /** HUA-04 S2: the answer the client received (resolution or rejection). */
  admin_response?: string | null;
  responded_at?: string | null;
  /** HUA-04 S1: the reservation the report is about (null on older reports). */
  reservation?: {
    id: number;
    start_date: string;
    end_date: string;
    status: string;
  } | null;

  user: {
    name: string;
    email: string;
  };

  store: {
    direction: string;
    title?: string;
  };

  evidences: {
    id: number;
    file_path: string;
    file_type: string;
  }[];
}


export interface Bodega {
    id: number;
    nameBodega: string;
    bodega: number;
    phoneNumber: string;
    email: string;
    country: string;
    status: 'Active' | 'Inactive';
}
