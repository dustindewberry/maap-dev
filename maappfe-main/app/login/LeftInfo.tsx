import Image from "next/image";
import { ArrowButton } from "../components/ArrowButton";

export default function LeftInfo() {
  return (
    <div
      className="relative max-w-[600px] min-h-[400px] md:h-screen flex items-center justify-center px-[12px] py-[24px] md:px-[72px] md:py-0 flex-shrink-0 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: 'url("/images/loginBg.png")' }}
    >
      <div className="max-w-[600px] w-full flex flex-col gap-3 z-10 text-center md:text-left">
        <div className="mb-2 flex justify-center md:justify-start">
          <Image
            src="/images/logoWhite.png"
            alt="Logo"
            width={129}
            height={63}
            priority
          />
        </div>

        <h2 className="h2-general text-white">
          When it comes to C-Level focused events, nobody does it better than Millennium.
        </h2>

        <p className="body-large text-white">
          Elevate your brand and gain unprecedented access to a gathering of elite C-Suite leaders spearheading digital transformations. As a sponsor, you'll not only showcase your commitment to driving the future but also connect directly with top executives from Fortune 100 companies. Discover a range of sponsorship opportunities designed to amplify your brand presence and engage with decision-makers at the forefront of their industries.
        </p>

        <div className="flex justify-center md:justify-start">
          <ArrowButton variant="white" href="http://mill-all.com/">
            Learn More
          </ArrowButton>
        </div>
      </div>
    </div>
  );
}
