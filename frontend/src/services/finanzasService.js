import api from './api';

const finanzasService = {
  obtenerCierre: async () => (await api.get('/cierre-caja')).data,
  cerrarCaja: async (datos) => (await api.post('/cierre-caja', datos)).data,
  reabrirCaja: async () => (await api.post('/cierre-caja/reabrir')).data,
  obtenerReporte: async (filtros) => {
    const params = new URLSearchParams();
    Object.entries(filtros).forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
      else if (value !== undefined && value !== null && value !== '') params.set(key, value);
    });
    return (await api.get('/liquidaciones/reporte', { params })).data;
  },
  obtenerLiquidaciones: async (periodo) => (await api.get('/liquidaciones/', { params: { periodo } })).data,
  obtenerHistorialVentas: async (filtros) => (await api.get('/pos/ventas/historial', { params: filtros })).data,
  descargarLiquidacionExcel: async (marcaId, periodo, nombreMarca, rango) => {
    const params = rango?.desde && rango?.hasta ? { desde: rango.desde, hasta: rango.hasta } : { periodo };
    const response = await api.get(`/liquidaciones/marca/${marcaId}/excel`, { params, responseType: 'blob' });
    const blobUrl = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    const safeName = String(nombreMarca || `marca_${marcaId}`).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.href = blobUrl;
    link.download = `Liquidacion_${safeName}_${rango?.desde ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  },
  // Genera las liquidaciones (solo meses cerrados) y baja un .xlsx por marca, sin ZIP.
  generarYDescargarLiquidaciones: async (periodo, marcaIds, { generar = true, nombres = {}, rango } = {}) => {
    if (generar) await api.post('/liquidaciones/generar', marcaIds, { params: { periodo } });
    let exportadas = 0;
    let sinVentas = 0;
    for (const marcaId of marcaIds) {
      try {
        await finanzasService.descargarLiquidacionExcel(marcaId, periodo, nombres[marcaId], rango);
        exportadas += 1;
        await new Promise((resolve) => setTimeout(resolve, 400)); // evita que el navegador bloquee descargas seguidas
      } catch (error) {
        if (error.response?.status !== 404) throw error;
        sinVentas += 1;
      }
    }
    return { exportadas, sinVentas };
  },
  marcarPagada: async (id, datos) => (await api.post(`/liquidaciones/${id}/pagar`, datos)).data,
};

export default finanzasService;
