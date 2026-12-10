import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImageIcon } from 'lucide-react'
import { useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { uploadEventImage } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Input } from '@/components/ui/input'
import { checkImage } from '@/lib/validation'
import { cn } from '@/lib/utils'
import type { OrgEvent } from '@/types/api'

export function MediaStep({ event }: { event: OrgEvent }) {
  return (
    <div className="grid gap-6">
      <ImageUpload
        event={event}
        kind="banner"
        label="Banner"
        hint="Shown at the top of your event page. Wide images work best (about 1600×600). JPEG, PNG or WebP, up to 2 MB."
        previewClass="aspect-[8/3] w-full"
      />
      <ImageUpload
        event={event}
        kind="logo"
        label="Event logo"
        hint="Square works best. JPEG, PNG or WebP, up to 2 MB."
        previewClass="size-28"
      />
    </div>
  )
}

interface ImageUploadProps {
  event: OrgEvent
  kind: 'banner' | 'logo'
  label: string
  hint: string
  previewClass: string
}

function ImageUpload({ event, kind, label, hint, previewClass }: ImageUploadProps) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const url = event[`${kind}_url`]

  const mutation = useMutation({
    mutationFn: (file: File) => uploadEventImage(event.id, kind, file),
    onSuccess: (saved) => {
      queryClient.setQueryData(['events', saved.id], saved)
      queryClient.invalidateQueries({ queryKey: ['events', 'list'] })
      toast.success(`${label} uploaded.`)
    },
    onError: (err) => setError(getFieldErrors(err)[kind] ?? getErrorMessage(err)),
  })

  function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow picking the same file again after an error
    if (!file) return
    const problem = checkImage(file)
    setError(problem)
    if (!problem) mutation.mutate(file)
  }

  const id = `${kind}-file`
  return (
    <div className="grid gap-3">
      <div className={cn('relative grid place-items-center overflow-hidden rounded-lg border bg-muted', previewClass)}>
        {url ? (
          <img src={url} alt={`Current ${label.toLowerCase()}`} className="size-full object-cover" />
        ) : (
          <ImageIcon aria-hidden className="size-8 text-muted-foreground" />
        )}
        {mutation.isPending && (
          <div className="absolute inset-0 grid place-items-center bg-background/70" role="status">
            <Spinner />
            <span className="sr-only">Uploading…</span>
          </div>
        )}
      </div>
      <FormField id={id} label={url ? `Replace ${label.toLowerCase()}` : label} error={error ?? undefined} hint={hint}>
        <Input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={mutation.isPending}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={onChange}
        />
      </FormField>
    </div>
  )
}
