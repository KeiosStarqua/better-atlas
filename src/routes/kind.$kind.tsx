import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/kind/$kind')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ params, search }) => {
    enforceCanonical('/kind/$kind', { kind: params.kind }, { ...search, kind: params.kind })
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  const { kind } = Route.useParams()
  return <ExplorePage search={{ ...search, kind }} />
}
