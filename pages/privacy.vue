<script setup lang="ts">
const config = useRuntimeConfig();
const pageDescription =
  "Datenschutzerklärung von WohnungsMarktBerlin – Informationen zur Datenverarbeitung, IP-Adressen, Cookies und Karten.";
useSeoMeta({
  title: "Datenschutzerklärung",
  description: pageDescription,
  ogTitle: "Datenschutzerklärung | WohnungsMarktBerlin",
  ogDescription: pageDescription,
  ogUrl: `${config.public.deploymentUrl}/privacy`,
  twitterTitle: "Datenschutzerklärung | WohnungsMarktBerlin",
  twitterDescription: pageDescription,
});
</script>

<template>
  <div class="max-w-2xl">
    <h1 class="py-4 text-xl">Datenschutzerklärung</h1>
    <p>
      Unsere Webseite erhebt keine personenbezogenen Daten, wir haben bemüht den
      Besuch so anonym wie möglich zu gestalten. Dennoch müssen wir über die
      Nutzung von IP-Adresse und Cookies informieren.
    </p>
    <h2 class="pb-2 pt-6 text-l font-semibold">
      Erhebung, Verarbeitung und Nutzung personenbezogener Daten
    </h2>
    <p>
      User können unsere Webseite nutzen, ohne ihre Identität preiszugeben. An
      keiner Stelle wird von Usern die Eingabe persönlicher Daten verlangt,
      daher werden auf unserer Webseite zu keinem Zeitpunkt personenbezogene
      Daten im Sinne der Datenschutz-Grundverordnung (DSGVO) erhoben,
      verarbeitet oder genutzt.
    </p>
    <p>
      Unsere Webseite wird auf Servern von
      <StyledNuxtLink
        to="https://www.netcup.com/de/kontakt/datenschutzerklaerung"
        target="_blank"
      >
        Netcup
      </StyledNuxtLink>
      gehostet, die sich innerhalb der Europäischen Union befinden. Zudem nutzen
      wir
      <StyledNuxtLink
        to="https://www.cloudflare.com/de-de/privacypolicy/"
        target="_blank"
      >
        Cloudflare
      </StyledNuxtLink>
      als DNS-Dienst und Content Delivery Network (CDN). Obwohl durch diese
      Services keine personenbezogenen Daten unserer Webseitenbesucher direkt
      durch uns erhoben werden, können diese Dienste typische Informationen wie
      <strong>IP-Adresse, Browser-Typ und Ähnliches</strong> erfassen. Für
      Details verweisen wir oben auf die Datenschutzerklärungen dieser Anbieter.
    </p>
    <h2 class="pb-2 pt-6 text-l font-semibold">Kartendarstellung</h2>
    <p>
      Um Wohnungen auf einer Karte zu zeigen, lädt dein Browser Kartendaten und
      Schriften von
      <StyledNuxtLink
        to="https://openfreemap.org/privacy/"
        target="_blank"
      >
        OpenFreeMap
      </StyledNuxtLink>
      (Hyperknot Software Kft., Ungarn). Das passiert nur auf Seiten mit einer
      Karte. Dabei werden an <strong>tiles.openfreemap.org</strong> technisch
      bedingt deine IP-Adresse, Browser-Informationen und der angezeigte
      Kartenausschnitt übertragen. Dein Standort wird nicht abgefragt.
    </p>
    <p>
      OpenFreeMap setzt nach eigenen Angaben keine Cookies, betreibt kein
      Tracking und speichert in den Zugriffsprotokollen keine IP-Adressen. Bei
      fehlgeschlagenen Anfragen und Angriffen können IP-Adressen kurzzeitig
      protokolliert werden.
    </p>
    <p>
      Wir nutzen den Dienst, um die Lage der Wohnungen anschaulich darzustellen.
      Das ist ein berechtigtes Interesse im Sinne von
      <StyledNuxtLink to="https://dsgvo-gesetz.de/art-6-dsgvo/">
        Art.6 Abs.1 lit. f DSGVO</StyledNuxtLink
      >.
    </p>
    <h2 class="pb-2 pt-6 text-l font-semibold">
      Kontakt zum Datenschutzbeauftragten
    </h2>
    <p>
      Sollten Sie Fragen zum Datenschutz haben, schreiben Sie uns bitte eine
      E-Mail an Malie.Bertram[at]Student.htw-berlin.de
    </p>
  </div>
</template>

<style scoped>
p {
  margin-bottom: 1rem;
  margin-top: 0.5rem;
}
</style>
