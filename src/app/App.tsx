import { createHashRouter, RouterProvider } from 'react-router-dom';
import { Layout } from './Layout';
import { HomePage } from './HomePage';
import { NotFound } from './NotFound';

const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'images-to-pdf',
        lazy: async () => ({ Component: (await import('../tools/images-to-pdf/ImagesToPdfPage')).default }),
      },
      {
        path: 'merge-pdf',
        lazy: async () => ({ Component: (await import('../tools/merge-pdf/MergePdfPage')).default }),
      },
      {
        path: 'compress-pdf',
        lazy: async () => ({ Component: (await import('../tools/compress-pdf/CompressPdfPage')).default }),
      },
      {
        path: 'organize-pdf',
        lazy: async () => ({ Component: (await import('../tools/organize-pdf/OrganizePdfPage')).default }),
      },
      {
        path: 'pdf-to-images',
        lazy: async () => ({ Component: (await import('../tools/pdf-to-images/PdfToImagesPage')).default }),
      },
      {
        path: 'sign-pdf',
        lazy: async () => ({ Component: (await import('../tools/sign-pdf/SignPdfPage')).default }),
      },
      {
        path: 'convert-images',
        lazy: async () => ({ Component: (await import('../tools/convert-images/ConvertImagesPage')).default }),
      },
      {
        path: 'remove-location',
        lazy: async () => ({ Component: (await import('../tools/remove-location/RemoveLocationPage')).default }),
      },
      {
        path: 'scan-to-pdf',
        lazy: async () => ({ Component: (await import('../tools/scan-to-pdf/ScanToPdfPage')).default }),
      },
      {
        path: 'stamp-pdf',
        lazy: async () => ({ Component: (await import('../tools/stamp-pdf/StampPdfPage')).default }),
      },
      {
        path: 'fill-pdf-form',
        lazy: async () => ({ Component: (await import('../tools/fill-pdf-form/FillPdfFormPage')).default }),
      },
      {
        path: 'protect-pdf',
        lazy: async () => ({ Component: (await import('../tools/protect-pdf/ProtectPdfPage')).default }),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
