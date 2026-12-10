import { Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { DriveLogo } from '@/components/layout/drive-logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/use-auth'
import { ApiError } from '@/services/api/errors'

type Mode = 'login' | 'register'
type Fields = { username: string; password: string; confirmation: string }
type FieldErrors = Partial<Record<keyof Fields, string>>

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/

function validate(mode: Mode, fields: Fields): FieldErrors {
  const errors: FieldErrors = {}
  if (!fields.username) errors.username = 'Ingresa tu nombre de usuario.'
  else if (fields.username.length < 3 || fields.username.length > 30) {
    errors.username = 'Debe tener entre 3 y 30 caracteres.'
  } else if (!USERNAME_PATTERN.test(fields.username)) {
    errors.username = 'Usa solo letras, números, punto, guion o guion bajo.'
  }

  if (!fields.password) errors.password = 'Ingresa tu contraseña.'
  else if (fields.password.length < 6 || fields.password.length > 100) {
    errors.password = 'Debe tener entre 6 y 100 caracteres.'
  }

  if (mode === 'register') {
    if (!fields.confirmation) errors.confirmation = 'Confirma tu contraseña.'
    else if (fields.password !== fields.confirmation) errors.confirmation = 'Las contraseñas no coinciden.'
  }

  return errors
}

function destinationFrom(state: unknown) {
  if (!state || typeof state !== 'object' || !('from' in state)) return '/drive'
  const from = (state as { from?: { pathname?: unknown } }).from
  return typeof from?.pathname === 'string' && from.pathname.startsWith('/drive') ? from.pathname : '/drive'
}

export function AuthPage({ mode }: { mode: Mode }) {
  const isLogin = mode === 'login'
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [fields, setFields] = useState<Fields>({ username: '', password: '', confirmation: '' })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [requestError, setRequestError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showSecurityHint] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  function update(field: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setRequestError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const nextErrors = validate(mode, fields)
    setErrors(nextErrors)
    setRequestError(null)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const credentials = { username: fields.username, password: fields.password }
      if (isLogin) await login(credentials)
      else await register(credentials)
      navigate(destinationFrom(location.state), { replace: true })
    } catch (error) {
      setRequestError(error instanceof ApiError ? error.message : 'No fue posible completar la solicitud.')
    } finally {
      setSubmitting(false)
    }
  }

  const topError = requestError || errors.username || errors.password || errors.confirmation

  return (
    <div
      className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10 text-[#1b1b1b]"
      style={{
        background:
          'radial-gradient(circle at 12% 10%, #f6dec8 0%, rgba(246, 222, 200, 0.35) 34%, transparent 60%), radial-gradient(circle at 88% 88%, #d7ece8 0%, rgba(215, 236, 232, 0.45) 42%, transparent 70%), linear-gradient(135deg, #f3e6da 0%, #eef2f3 55%, #e3f0ee 100%)',
      }}
    >

      <div className="w-full max-w-[440px] space-y-4">
        {/* Tarjeta principal estilo Microsoft */}
        <section className="border border-black/5 bg-white p-8 shadow-[0_2px_10px_rgba(0,0,0,0.08)] sm:p-11">
          <div className="mb-4 flex items-center gap-2.5">
            <DriveLogo className="size-6 shrink-0" />
            <span className="text-[17px] font-semibold tracking-tight text-[#5e5e5e]">Conducir</span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-[#1b1b1b]">
            {isLogin ? 'Iniciar sesión' : 'Crea tu cuenta'}
          </h1>

          {topError && (
            <p className="mt-3 text-sm leading-snug text-[#c42b1c]" role="alert">
              {topError}
            </p>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
            <UnderlineField
              id="username"
              label="Nombre de usuario"
              hasError={Boolean(errors.username)}
            >
              <Input
                id="username"
                name="username"
                placeholder="Nombre de usuario"
                autoComplete="username"
                value={fields.username}
                onChange={(e) => update('username', e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'username-error' : undefined}
                autoFocus
                className={`h-9 rounded-none border-0 border-b bg-transparent px-0 text-[15px] text-[#1b1b1b] placeholder:text-[#605e5c] shadow-none focus-visible:ring-0 ${
                  errors.username
                    ? 'border-[#c42b1c] focus-visible:border-[#c42b1c]'
                    : 'border-[#8a8886] focus-visible:border-[#0067b8]'
                }`}
              />
            </UnderlineField>

            <UnderlineField
              id="password"
              label="Contraseña"
              hasError={Boolean(errors.password)}
            >
              <div className="relative flex items-center">
                <Input
                  id="password"
                  name="password"
                  placeholder="Contraseña"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  value={fields.password}
                  onChange={(e) => update('password', e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  className={`h-9 rounded-none border-0 border-b bg-transparent px-0 pr-9 text-[15px] text-[#1b1b1b] placeholder:text-[#605e5c] shadow-none focus-visible:ring-0 ${
                    errors.password
                      ? 'border-[#c42b1c] focus-visible:border-[#c42b1c]'
                      : 'border-[#8a8886] focus-visible:border-[#0067b8]'
                  }`}
                />
                <button
                  type="button"
                  className="absolute right-0 grid size-8 place-items-center text-[#605e5c] transition-colors hover:text-[#1b1b1b]"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </UnderlineField>

            {!isLogin && (
              <UnderlineField
                id="confirmation"
                label="Confirmar contraseña"
                hasError={Boolean(errors.confirmation)}
              >
                <Input
                  id="confirmation"
                  name="confirmation"
                  placeholder="Confirmar contraseña"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={fields.confirmation}
                  onChange={(e) => update('confirmation', e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.confirmation)}
                  aria-describedby={errors.confirmation ? 'confirmation-error' : undefined}
                  className={`h-9 rounded-none border-0 border-b bg-transparent px-0 text-[15px] text-[#1b1b1b] placeholder:text-[#605e5c] shadow-none focus-visible:ring-0 ${
                    errors.confirmation
                      ? 'border-[#c42b1c] focus-visible:border-[#c42b1c]'
                      : 'border-[#8a8886] focus-visible:border-[#0067b8]'
                  }`}
                />
              </UnderlineField>
            )}

            <div className="pt-1 text-[13px] text-[#1b1b1b]">
              {isLogin ? '¿No tienes una cuenta?' : '¿Ya tienes una cuenta?'}{' '}
              <Link
                className="text-[#0067b8] hover:text-[#005da6] hover:underline"
                to={isLogin ? '/register' : '/login'}
                state={location.state}
              >
                {isLogin ? 'Crea una' : 'Inicia sesión'}
              </Link>
            </div>

            <div className="pt-1">
              {showSecurityHint && (
                <p className="mt-2 text-xs leading-relaxed text-[#605e5c]">
                  Tu contraseña nunca se almacena en este navegador y se envía protegida al servicio de Conducir.
                </p>
              )}
            </div>

            <div className="flex justify-end pt-5">
              <Button
                type="submit"
                disabled={submitting}
                className="h-9 min-w-[108px] rounded-none bg-[#0067b8] px-6 text-[15px] font-normal text-white shadow-none hover:bg-[#005da6] disabled:opacity-60"
              >
                {submitting && <LoaderCircle className="mr-2 size-4 animate-spin" />}
                {submitting
                  ? isLogin
                    ? 'Iniciando…'
                    : 'Creando…'
                  : isLogin
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}

function UnderlineField({
  id,
  label,
  hasError,
  children,
}: {
  id: string
  label: string
  hasError?: boolean
  children: ReactNode
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {children}
      {hasError && <span id={`${id}-error`} className="sr-only" />}
    </div>
  )
}