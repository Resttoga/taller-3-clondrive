import logo from '@/assets/conducir-logo.png'

export function DriveLogo({ className = 'size-9' }: { className?: string }) {
  return <img src={logo} alt="" aria-hidden="true" draggable={false} className={`${className} shrink-0 object-contain`} />
}
