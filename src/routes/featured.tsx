import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/featured')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ search }) => {
    enforceCanonical('/featured', {}, { ...search, featured: '1' })
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  return <ExplorePage search={{ ...search, featured: '1' }} />
}
