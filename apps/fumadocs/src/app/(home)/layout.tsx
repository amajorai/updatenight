import { HomeLayout } from "fumadocs-ui/layouts/home";

import { GithubLink } from "@/components/github-link";
import { getGithubStars } from "@/lib/github-stars";
import { baseOptions } from "@/lib/layout.shared";

export default async function Layout({ children }: LayoutProps<"/">) {
  const stars = await getGithubStars();

  return (
    <HomeLayout
      {...baseOptions()}
      links={
        stars === null
          ? []
          : [
              {
                children: <GithubLink stars={stars} />,
                secondary: true,
                type: "custom",
              },
            ]
      }
    >
      {children}
    </HomeLayout>
  );
}
