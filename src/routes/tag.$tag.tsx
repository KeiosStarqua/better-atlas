import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/tag/$tag')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ params, search }) => {
    enforceCanonical('/tag/$tag', { tag: params.tag }, { ...search, tags: params.tag })
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  const { tag } = Route.useParams()
  return <ExplorePage search={{ ...search, tags: tag }} />
}
