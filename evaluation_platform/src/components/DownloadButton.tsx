import { ReactNode, useMemo } from 'react';


type DownloadButtonProps = {
  href: string,
  name: string,
  className: string,
  children: ReactNode
}

export default function DownloadButton(props: DownloadButtonProps) {
  // We need to resolve non-same-origin URLs because Chrome / Firefox will not allow cross-origin
  // downloads for security reasons. See https://caniuse.com/download
  const resolvedUrl = useMemo(() => {
    if (props.href.startsWith('/')) return props.href;

    // If the provided URL is not a local path, assume it's an S3 URL
    const pathname = new URL(props.href).pathname;
    return pathname.replaceAll(/^\/rli\/final_eval/g, '/tasks');
  }, [props.href]);

  return (
    <a
      href={resolvedUrl}
      target="_blank"
      rel="noopener noreferrer"
      download={props.name}
      className={props.className}
    >
      {props.children}
    </a>
  )
}
