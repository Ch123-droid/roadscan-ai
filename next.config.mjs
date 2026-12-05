/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true },
  webpack: (config) => {
    config.resolve.alias["onnxruntime-node"] = false;
    return config;
  },
};

export default nextConfig;
