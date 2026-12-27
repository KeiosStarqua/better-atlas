import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/app/$app')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ params, search }) => {
    enforceCanonical('/app/$app', { app: params.app }, { ...search, app: params.app })
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  const { app } = Route.useParams()
  return <ExplorePage search={{ ...search, app }} />
}
