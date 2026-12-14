import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  Recycle,
  ShieldAlert,
  Truck,
  Weight,
} from 'lucide-react'
import { supabase, supabaseConfigurationError } from '../lib/supabaseClient'

const initialForm = {
  numero_guia: '',
  id_proveedor: '',
  id_tipo_residuo: '',
  patente_camion: '',
  estado_recepcion: 'APROBADO',
  cantidad_total: '',
  cantidad_rechazada_vertedero: '0',
  peso_unitario_kg: '',
  ubicacion_patio_rechazo: 'Zona Cuarentena Patio',
  motivo_rechazo: '',
  observacion_rechazo: '',
}

const motivosRechazo = [
  'Contaminación con aceites / hidrocarburos',
  'Exceso de humedad / lodo / materia orgánica',
  'Polímero no procesable / mezcla no declarada',
  'Presencia de metales / madera / cuerdas',
  'Material degradado por sol / quebradizo',
]

const numberFormat = new Intl.NumberFormat('es-CL', {
  maximumFractionDigits: 2,
})

function formatKg(value) {
  return `${numberFormat.format(value)} kg`
}

function getKilosGuia(guia) {
  const aceptados = Number(guia.kilos_teoricos_aceptados || guia.kilos_recibidos || 0)
  const rechazados = Number(guia.kilos_teoricos_rechazados || guia.kilos_rechazados || 0)
  const total = guia.kilos_totales_guia == null
    ? aceptados + rechazados
    : Number(guia.kilos_totales_guia) || 0

  return { aceptados, rechazados, total }
}

function formatFolioInterno(id) {
  return `REC-${String((Number(id) || 0) + 1).padStart(4, '0')}`
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

export default function RecepcionPatio({ user }) {
  const [proveedores, setProveedores] = useState([])
  const [tiposResiduo, setTiposResiduo] = useState([])
  const [guias, setGuias] = useState([])
  const [nextFolio, setNextFolio] = useState('REC-0001')
  const [form, setForm] = useState(initialForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const tipoSeleccionado = useMemo(
    () => tiposResiduo.find(
      (tipo) => String(tipo.id_tipo_residuo) === form.id_tipo_residuo,
    ),
    [form.id_tipo_residuo, tiposResiduo],
  )

  const cantidadTotal = Number(form.cantidad_total) || 0
  const cantidadRechazadaIngresada = Number(form.cantidad_rechazada_vertedero) || 0
  const cantidadAceptada = form.estado_recepcion === 'APROBADO'
    ? cantidadTotal
    : form.estado_recepcion === 'RECHAZO_TOTAL'
      ? 0
      : Math.max(0, cantidadTotal - cantidadRechazadaIngresada)
  const cantidadRechazada = form.estado_recepcion === 'APROBADO'
    ? 0
    : form.estado_recepcion === 'RECHAZO_TOTAL'
      ? cantidadTotal
      : cantidadRechazadaIngresada
  const pesoUnitario = Number(form.peso_unitario_kg) || 0
  const kilosAceptados = Number((cantidadAceptada * pesoUnitario).toFixed(2))
  const kilosRechazados = Number((cantidadRechazada * pesoUnitario).toFixed(2))
  const kilosTotalesGuia = Number((kilosAceptados + kilosRechazados).toFixed(2))
  const rechazoParcialError = form.estado_recepcion !== 'RECHAZO_PARCIAL'
    ? ''
    : !Number.isInteger(cantidadTotal) || cantidadTotal <= 0
      ? 'Ingresa primero el total de unidades de la guía.'
      : !Number.isInteger(cantidadRechazadaIngresada) || cantidadRechazadaIngresada <= 0
      ? 'Ingresa una cantidad de unidades rechazadas mayor a 0.'
      : cantidadRechazadaIngresada >= cantidadTotal
        ? 'La cantidad rechazada es igual o mayor al total; corresponde usar "Rechazo Total".'
        : ''
  const kilosUltimasRecepciones = guias.reduce(
    (totals, guia) => {
      const kilos = getKilosGuia(guia)
      return {
        aceptados: totals.aceptados + kilos.aceptados,
        rechazados: totals.rechazados + kilos.rechazados,
        total: totals.total + kilos.total,
      }
    },
    { aceptados: 0, rechazados: 0, total: 0 },
  )

  async function getNextFolio() {
    const { data, error: queryError } = await supabase
      .from('recepciones_guia')
      .select('id_recepcion')
      .order('id_recepcion', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (queryError) throw queryError
    return formatFolioInterno(data?.id_recepcion)
  }

  async function loadGuias() {
    const { data, error: queryError } = await supabase
      .from('recepciones_guia')
      .select(`
        id_recepcion,
        folio_interno,
        numero_guia,
        patente_camion,
        estado_recepcion,
        kilos_recibidos,
        kilos_rechazados,
        kilos_totales_guia,
        estado_patio_rechazo,
        ubicacion_patio_rechazo,
        fecha_retiro_vertedero,
        patente_camion_vertedero,
        motivo_rechazo,
        observacion_rechazo,
        usuario_nombre,
        notificado_proveedor,
        kilos_teoricos_aceptados,
        kilos_teoricos_rechazados,
        creado_en,
        proveedores ( razon_social ),
        tipos_residuo ( codigo, nombre )
      `)
      .order('id_recepcion', { ascending: false })
      .limit(5)

    if (queryError) throw queryError
    setGuias(data ?? [])
  }

  useEffect(() => {
    let active = true

    async function loadPageData() {
      setLoading(true)
      setError('')

      if (!supabase) {
        setLoading(false)
        return
      }

      try {
        const [proveedoresResult, tiposResult, latestReceiptResult] = await Promise.all([
          supabase
            .from('proveedores')
            .select('id_proveedor, rut_empresa, razon_social')
            .order('razon_social'),
          supabase
            .from('tipos_residuo')
            .select('id_tipo_residuo, codigo, nombre, peso_teorico_unidad_kg, limite_merma_tolerada')
            .neq('codigo', 'EPS-BLOQ')
            .order('nombre'),
          supabase
            .from('recepciones_guia')
            .select('id_recepcion')
            .order('id_recepcion', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ])

        if (proveedoresResult.error) throw proveedoresResult.error
        if (tiposResult.error) throw tiposResult.error
        if (latestReceiptResult.error) throw latestReceiptResult.error

        const { data, error: guiasError } = await supabase
          .from('recepciones_guia')
          .select(`
            id_recepcion,
            folio_interno,
            numero_guia,
            patente_camion,
            estado_recepcion,
            kilos_recibidos,
            kilos_rechazados,
            kilos_totales_guia,
            estado_patio_rechazo,
            ubicacion_patio_rechazo,
            fecha_retiro_vertedero,
            patente_camion_vertedero,
            motivo_rechazo,
            observacion_rechazo,
            usuario_nombre,
            notificado_proveedor,
            kilos_teoricos_aceptados,
            kilos_teoricos_rechazados,
            creado_en,
            proveedores ( razon_social ),
            tipos_residuo ( codigo, nombre )
          `)
          .order('id_recepcion', { ascending: false })
          .limit(5)

        if (guiasError) throw guiasError
        if (!active) return

        setProveedores(proveedoresResult.data ?? [])
        setTiposResiduo(tiposResult.data ?? [])
        setGuias(data ?? [])
        setNextFolio(formatFolioInterno(latestReceiptResult.data?.id_recepcion))
      } catch (loadError) {
        if (active) setError(`No se pudieron cargar los datos: ${getErrorMessage(loadError)}`)
      } finally {
        if (active) setLoading(false)
      }
    }

    loadPageData()

    return () => {
      active = false
    }
  }, [])

  function updateForm(event) {
    const { name, value } = event.target
    if (name === 'id_tipo_residuo') {
      const tipo = tiposResiduo.find((item) => String(item.id_tipo_residuo) === value)
      setForm((current) => ({
        ...current,
        id_tipo_residuo: value,
        peso_unitario_kg: Number(tipo?.peso_teorico_unidad_kg || 0),
      }))
      return
    }

    setForm((current) => ({
      ...current,
      [name]: ['numero_guia', 'patente_camion'].includes(name) ? value.toUpperCase() : value,
    }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (!supabase) {
      setError(supabaseConfigurationError)
      return
    }
    if (!form.numero_guia.trim() || !form.patente_camion.trim() || !form.id_proveedor || !form.id_tipo_residuo) {
      setError('Completa la empresa proveedora, patente, guía y tipo de residuo.')
      return
    }
    if (!Number.isInteger(cantidadTotal) || cantidadTotal <= 0) {
      setError('Ingresa el total de unidades declaradas en la guía como entero mayor a 0.')
      return
    }
    if (form.estado_recepcion === 'RECHAZO_PARCIAL' && rechazoParcialError) {
      setError(rechazoParcialError)
      return
    }
    if (!Number.isFinite(pesoUnitario) || pesoUnitario <= 0) {
      setError('Ingresa un peso unitario promedio mayor a 0 kg.')
      return
    }
    if (form.estado_recepcion !== 'APROBADO' && (
      !form.motivo_rechazo || !form.observacion_rechazo.trim()
    )) {
      setError('Para registrar un rechazo, selecciona el motivo principal y agrega una observación detallada.')
      return
    }

    setSaving(true)

    try {
      const folioInterno = await getNextFolio()
      const recepcion = {
        folio_interno: folioInterno,
        numero_guia: form.numero_guia.trim().toUpperCase(),
        patente_camion: form.patente_camion.trim().toUpperCase(),
        id_proveedor: form.id_proveedor,
        id_tipo_residuo: form.id_tipo_residuo,
        estado_recepcion: form.estado_recepcion,
        kilos_recibidos: kilosAceptados,
        kilos_rechazados: kilosRechazados,
        estado_patio_rechazo: form.estado_recepcion === 'APROBADO'
          ? null
          : 'EN_PATIO_ESPERANDO_VERTEDERO',
        ubicacion_patio_rechazo: form.estado_recepcion === 'APROBADO'
          ? null
          : form.ubicacion_patio_rechazo.trim() || 'Zona Cuarentena Patio',
        fecha_retiro_vertedero: null,
        patente_camion_vertedero: null,
        motivo_rechazo: form.estado_recepcion === 'APROBADO' ? null : form.motivo_rechazo,
        observacion_rechazo: form.estado_recepcion === 'APROBADO' ? null : form.observacion_rechazo.trim(),
        notificado_proveedor: false,
        usuario_nombre: user.nombre_completo,
        cantidad_aceptada: cantidadAceptada,
        cantidad_rechazada_vertedero: cantidadRechazada,
        peso_unitario_kg: pesoUnitario,
        kilos_teoricos_aceptados: kilosAceptados,
        kilos_teoricos_rechazados: kilosRechazados,
      }

      const { data: nuevaRecepcion, error: insertError } = await supabase
        .from('recepciones_guia')
        .insert(recepcion)
        .select(`
          id_recepcion,
          folio_interno,
          numero_guia,
          patente_camion,
          estado_recepcion,
          kilos_recibidos,
          kilos_rechazados,
          estado_patio_rechazo,
          ubicacion_patio_rechazo,
          fecha_retiro_vertedero,
          patente_camion_vertedero,
          motivo_rechazo,
          observacion_rechazo,
          usuario_nombre,
          notificado_proveedor,
          kilos_teoricos_aceptados,
          kilos_teoricos_rechazados,
          creado_en
        `)
        .single()

      if (insertError) throw insertError
      setNextFolio(formatFolioInterno(nuevaRecepcion.id_recepcion))

      const { error: auditError } = await supabase
        .from('logs_auditoria')
        .insert({
          tabla_afectada: 'recepciones_guia',
          id_registro: Number(nuevaRecepcion?.id_recepcion) || 0,
          operacion: 'INSERT',
          datos_nuevos: nuevaRecepcion,
          usuario_nombre: user.nombre_completo,
        })

      if (auditError) {
        setForm(initialForm)
        try {
          await loadGuias()
        } catch (refreshError) {
          setError(`La recepción se guardó, pero falló la auditoría y no se pudo actualizar la lista: ${getErrorMessage(refreshError)}`)
          return
        }
        setError(`La recepción se guardó, pero falló el registro de auditoría: ${getErrorMessage(auditError)}`)
        return
      }

      setForm(initialForm)
      setNotice('Recepción registrada correctamente.')
      try {
        await loadGuias()
      } catch (refreshError) {
        setError(`La recepción y su auditoría se guardaron, pero no se pudo actualizar la lista: ${getErrorMessage(refreshError)}`)
      }
    } catch (submitError) {
      setError(`No se pudo completar la recepción: ${getErrorMessage(submitError)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="rounded-2xl bg-emerald-800 p-5 text-white shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white/15 p-3" aria-hidden="true">
              <Recycle className="h-7 w-7" />
            </div>
            <div>
              <p className="text-sm font-medium text-emerald-100">GreenSpot · Puerto Montt</p>
              <h1 className="text-2xl font-bold tracking-tight">Recepción en patio</h1>
            </div>
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm text-emerald-100">
            <Truck className="h-4 w-4" aria-hidden="true" />
            Registro de ingreso · los rechazos quedan separados del stock operativo
          </p>
        </header>

        {error && (
          <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        {notice && (
          <div role="status" className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>{notice}</p>
          </div>
        )}

        <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Nueva recepción</h2>
            <span className="rounded-full bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-900">
              Folio Interno Automático: {nextFolio}
            </span>
          </div>
          {loading ? (
            <div className="flex items-center gap-3 py-8 text-slate-600" role="status">
              <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
              Cargando proveedores y residuos...
            </div>
          ) : (
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="numero_guia" className="mb-2 block text-sm font-semibold">
                  N° Guía de Despacho del Camión (Documento SII / Transportista)
                </label>
                <input
                  id="numero_guia"
                  name="numero_guia"
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  required
                  value={form.numero_guia}
                  onChange={updateForm}
                  placeholder="Ej: GD-84920"
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base uppercase outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="id_proveedor" className="mb-2 block text-sm font-semibold">
                  Empresa Proveedora
                </label>
                <select
                  id="id_proveedor"
                  name="id_proveedor"
                  required
                  value={form.id_proveedor}
                  onChange={updateForm}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="">Selecciona un proveedor</option>
                  {proveedores.map((proveedor) => (
                    <option key={proveedor.id_proveedor} value={proveedor.id_proveedor}>
                      {proveedor.razon_social} · {proveedor.rut_empresa}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="patente_camion" className="mb-2 block text-sm font-semibold">
                  Patente Camión
                </label>
                <input
                  id="patente_camion"
                  name="patente_camion"
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  required
                  value={form.patente_camion}
                  onChange={updateForm}
                  placeholder="Ej: LK-TX-24"
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base uppercase outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label htmlFor="id_tipo_residuo" className="mb-2 block text-sm font-semibold">
                  Tipo de residuo
                </label>
                <select
                  id="id_tipo_residuo"
                  name="id_tipo_residuo"
                  required
                  value={form.id_tipo_residuo}
                  onChange={updateForm}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="">Selecciona un residuo</option>
                  {tiposResiduo.map((tipo) => (
                    <option key={tipo.id_tipo_residuo} value={tipo.id_tipo_residuo}>
                      {tipo.codigo} · {tipo.nombre} · {formatKg(Number(tipo.peso_teorico_unidad_kg))}
                      /unidad
                    </option>
                  ))}
                </select>
                {tipoSeleccionado && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                    <Weight className="h-4 w-4" aria-hidden="true" />
                    Peso unitario utilizado: {formatKg(pesoUnitario)}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="estado_recepcion" className="mb-2 block text-sm font-semibold">
                  Resultado de Inspección
                </label>
                <select
                  id="estado_recepcion"
                  name="estado_recepcion"
                  value={form.estado_recepcion}
                  onChange={updateForm}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="APROBADO">Aprobado — lote completo ingresa a patio/molino</option>
                  <option value="RECHAZO_PARCIAL">Rechazo parcial — lo rechazado queda en cuarentena</option>
                  <option value="RECHAZO_TOTAL">Rechazo total — lote completo queda en cuarentena</option>
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cantidad_total" className="mb-2 block text-sm font-semibold">
                    Unidades totales declaradas en la guía
                  </label>
                  <input
                    id="cantidad_total"
                    name="cantidad_total"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    required
                    value={form.cantidad_total}
                    onChange={updateForm}
                    placeholder="0"
                    className="min-h-14 w-full rounded-xl border border-slate-300 px-4 text-xl font-bold outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                {form.estado_recepcion === 'RECHAZO_PARCIAL' ? (
                  <div>
                    <label htmlFor="cantidad_rechazada_vertedero" className="mb-2 block text-sm font-semibold">
                      Unidades que vienen malas
                    </label>
                    <input
                      id="cantidad_rechazada_vertedero"
                      name="cantidad_rechazada_vertedero"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={cantidadTotal > 1 ? cantidadTotal - 1 : undefined}
                      step="1"
                      required
                      value={form.cantidad_rechazada_vertedero}
                      onChange={updateForm}
                      placeholder="0"
                      aria-invalid={Boolean(rechazoParcialError)}
                      aria-describedby={rechazoParcialError ? 'cantidad_rechazada_error' : undefined}
                      className="min-h-14 w-full rounded-xl border border-slate-300 px-4 text-xl font-bold outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                    />
                    {rechazoParcialError && (
                      <p id="cantidad_rechazada_error" role="alert" className="mt-2 text-sm font-semibold text-red-800">
                        {rechazoParcialError}
                      </p>
                    )}
                    <p className="mt-2 text-sm text-slate-600">
                      Unidades aceptadas calculadas: {cantidadAceptada}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                    Unidades aceptadas: <strong>{cantidadAceptada}</strong>
                    <span className="mx-2">·</span>
                    Unidades rechazadas: <strong>{cantidadRechazada}</strong>
                  </div>
                )}
                <div>
                  <label htmlFor="peso_unitario_kg" className="mb-2 block text-sm font-semibold">
                    Peso promedio por unidad (kg)
                  </label>
                  <input
                    id="peso_unitario_kg"
                    name="peso_unitario_kg"
                    type="number"
                    inputMode="decimal"
                    min="0.001"
                    step="any"
                    required
                    value={form.peso_unitario_kg}
                    onChange={updateForm}
                    placeholder="0"
                    className="min-h-14 w-full rounded-xl border border-slate-300 px-4 text-xl font-bold outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                  {tipoSeleccionado && (
                    <p className="mt-2 text-sm text-slate-600">
                      Peso teórico de referencia: {formatKg(Number(tipoSeleccionado.peso_teorico_unidad_kg) || 0)}
                    </p>
                  )}
                </div>
              </div>

              {form.estado_recepcion !== 'APROBADO' && (
                <section className="space-y-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 text-amber-950">
                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                    <h3 className="font-bold">Registro obligatorio del rechazo</h3>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-white p-3">
                      <p className="text-sm font-semibold text-slate-600">Kilos recibidos</p>
                      <p className="mt-1 text-xl font-black text-emerald-900">{formatKg(kilosAceptados)}</p>
                    </div>
                    <div className="rounded-lg bg-white p-3">
                      <p className="text-sm font-semibold text-slate-600">Kilos rechazados en cuarentena</p>
                      <p className="mt-1 text-xl font-black text-red-800">{formatKg(kilosRechazados)}</p>
                    </div>
                  </div>
                  <div>
                    <p className="rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm font-semibold text-amber-950">
                      Material rechazado ingresa a Zona de Cuarentena en Patio (acopio temporal hasta retiro por camión de vertedero costeado por el proveedor).
                    </p>
                  </div>
                  <div>
                    <label htmlFor="ubicacion_patio_rechazo" className="mb-2 block text-sm font-semibold">
                      Sector / Ubicación en Patio Cuarentena (opcional)
                    </label>
                    <input
                      id="ubicacion_patio_rechazo"
                      name="ubicacion_patio_rechazo"
                      type="text"
                      value={form.ubicacion_patio_rechazo}
                      onChange={updateForm}
                      placeholder="Zona Cuarentena Patio"
                      className="min-h-12 w-full rounded-xl border border-amber-300 bg-white px-4 text-base outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="motivo_rechazo" className="mb-2 block text-sm font-semibold">
                      Motivo Principal del Rechazo
                    </label>
                    <select
                      id="motivo_rechazo"
                      name="motivo_rechazo"
                      required
                      value={form.motivo_rechazo}
                      onChange={updateForm}
                      className="min-h-12 w-full rounded-xl border border-amber-300 bg-white px-4 text-base outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
                    >
                      <option value="">Selecciona el motivo</option>
                      {motivosRechazo.map((motivo) => (
                        <option key={motivo} value={motivo}>{motivo}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="observacion_rechazo" className="mb-2 block text-sm font-semibold">
                      Observación detallada
                    </label>
                    <textarea
                      id="observacion_rechazo"
                      name="observacion_rechazo"
                      rows="3"
                      required
                      value={form.observacion_rechazo}
                      onChange={updateForm}
                      placeholder="Describe qué condición se encontró en el camión..."
                      className="w-full rounded-xl border border-amber-300 bg-white px-4 py-3 text-base outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
                    />
                  </div>
                </section>
              )}

              {form.estado_recepcion === 'APROBADO' && (
                <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950">
                  El lote aprobado ingresa completo al acopio de planta. Los kilos rechazados se mantienen fuera del inventario y del proceso interno.
                </p>
              )}
              {form.estado_recepcion !== 'APROBADO' && (
                <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
                  El material rechazado permanece acopiado en cuarentena y no ingresa a pesajes de Molino ni al stock operativo.
                </p>
              )}

              <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4">
                <h3 className="mb-3 font-bold text-emerald-950">Resumen calculado antes de guardar</h3>
                <p className="mb-3 text-center text-base font-bold text-emerald-950">
                  Aceptados: {formatKg(kilosAceptados)} + Rechazados: {formatKg(kilosRechazados)} = Total Guía: {formatKg(kilosTotalesGuia)}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-3">
                    <p className="text-sm text-slate-600">Kilos Aceptados</p>
                    <p className="mt-1 text-xl font-bold text-emerald-800">{formatKg(kilosAceptados)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3">
                    <p className="text-sm text-slate-600">Kilos Rechazados</p>
                    <p className="mt-1 text-xl font-bold text-red-800">{formatKg(kilosRechazados)}</p>
                  </div>
                  <div className="rounded-lg bg-emerald-800 p-3 text-white">
                    <p className="text-sm text-emerald-100">Total Guía (kg)</p>
                    <p className="mt-1 text-xl font-bold">{formatKg(kilosTotalesGuia)}</p>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || proveedores.length === 0 || tiposResiduo.length === 0}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 text-base font-bold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {saving ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Guardando recepción...
                  </>
                ) : (
                  <>
                    <ClipboardList className="h-5 w-5" aria-hidden="true" />
                    Registrar recepción
                  </>
                )}
              </button>
            </form>
          )}
        </section>

        <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="text-lg font-bold">Últimas guías</h2>
            <p className="mt-1 text-sm text-slate-600">Solo los kilos recibidos se incorporan al acopio de planta; los rechazados quedan en cuarentena, separados del stock operativo.</p>
          </div>
          {guias.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              Aún no hay guías registradas.
            </p>
          ) : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-3">
                <article className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-sm font-bold text-emerald-900">Kilos recibidos y aceptados · últimas 5 guías</p>
                  <p className="mt-1 text-2xl font-black text-emerald-950">{formatKg(kilosUltimasRecepciones.aceptados)}</p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm font-bold text-slate-700">Kilos rechazados · últimas 5 guías</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">{formatKg(kilosUltimasRecepciones.rechazados)}</p>
                </article>
                <article className="rounded-xl border border-sky-200 bg-sky-50 p-4">
                  <p className="text-sm font-bold text-sky-900">Total Guía · últimas 5 guías</p>
                  <p className="mt-1 text-2xl font-black text-sky-950">{formatKg(kilosUltimasRecepciones.total)}</p>
                </article>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-300 text-xs uppercase text-slate-500">
                      <th className="px-3 py-3 font-semibold">Folio / Guía</th>
                      <th className="px-3 py-3 font-semibold">Proveedor / Residuo</th>
                      <th className="px-3 py-3 font-semibold">Estado</th>
                      <th className="px-3 py-3 text-right font-semibold">Kilos Aceptados</th>
                      <th className="px-3 py-3 text-right font-semibold">Kilos Rechazados</th>
                      <th className="px-3 py-3 text-right font-semibold">Total Guía (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {guias.map((guia) => {
                      const kilos = getKilosGuia(guia)
                      return (
                        <tr key={guia.id_recepcion} className="align-top">
                          <td className="px-3 py-4">
                            <p className="font-bold text-emerald-900">{guia.folio_interno}</p>
                            <p className="mt-1 font-semibold">{guia.numero_guia}</p>
                            <p className="text-xs text-slate-500">Patente: {guia.patente_camion || 'No informada'}</p>
                          </td>
                          <td className="px-3 py-4">
                            <p className="font-semibold">{guia.proveedores?.razon_social ?? 'Proveedor'}</p>
                            <p className="text-xs text-slate-600">
                              {guia.tipos_residuo?.codigo} · {guia.tipos_residuo?.nombre}
                            </p>
                            {guia.motivo_rechazo && (
                              <p className="mt-1 max-w-xs text-xs text-red-800">
                                {guia.motivo_rechazo}: {guia.observacion_rechazo}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-4">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                              guia.estado_recepcion === 'RECHAZO_TOTAL'
                                ? 'bg-red-100 text-red-900'
                                : guia.estado_recepcion === 'RECHAZO_PARCIAL'
                                  ? 'bg-amber-100 text-amber-950'
                                  : 'bg-emerald-100 text-emerald-900'
                            }`}>
                              {guia.estado_recepcion || 'APROBADO'}
                            </span>
                          </td>
                          <td className="px-3 py-4 text-right font-semibold text-emerald-900">{formatKg(kilos.aceptados)}</td>
                          <td className="px-3 py-4 text-right font-semibold text-red-800">{formatKg(kilos.rechazados)}</td>
                          <td className="px-3 py-4 text-right font-bold text-slate-900">{formatKg(kilos.total)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-400 bg-slate-100 font-bold">
                      <th scope="row" colSpan="3" className="px-3 py-3 text-right">Totales últimas 5 guías</th>
                      <td className="px-3 py-3 text-right text-emerald-900">{formatKg(kilosUltimasRecepciones.aceptados)}</td>
                      <td className="px-3 py-3 text-right text-red-800">{formatKg(kilosUltimasRecepciones.rechazados)}</td>
                      <td className="px-3 py-3 text-right">{formatKg(kilosUltimasRecepciones.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
