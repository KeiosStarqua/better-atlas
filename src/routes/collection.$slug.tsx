import { createFileRoute } from '@tanstack/react-router'
import { ExplorePage } from '#/components/ExplorePage'
import { enforceCanonical } from '#/lib/explore-route'
import { validateHomeSearch } from '#/lib/route-search'

export const Route = createFileRoute('/collection/$slug')({
  validateSearch: validateHomeSearch,
  beforeLoad: ({ params, search }) => {
    enforceCanonical(
      '/collection/$slug',
      { slug: params.slug },
      { ...search, collection: params.slug },
    )
  },
  component: Page,
})

function Page() {
  const search = Route.useSearch()
  const { slug } = Route.useParams()
  return <ExplorePage search={{ ...search, collection: slug }} />
}
