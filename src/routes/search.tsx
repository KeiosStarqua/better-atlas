import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/search')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ search }) => {
    enforceCanonical('/search', {}, search)
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  return <ExplorePage search={search} />
}
