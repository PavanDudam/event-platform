import { PlusIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

// Block 1 shell. Stats, upcoming/past events and recent registrations arrive in block 5.
export function DashboardPage() {
  const { org } = useAuth()

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome, {org?.name}</h1>
          <p className="text-muted-foreground">Here's what's happening with your events.</p>
        </div>
        <Button nativeButton={false} render={<Link to="/app/events/new" />}>
          <PlusIcon />
          Create event
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>No events yet</CardTitle>
          <CardDescription>Create your first event to start collecting registrations.</CardDescription>
        </CardHeader>
      </Card>
    </div>
  )
}
