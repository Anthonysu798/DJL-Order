// fr-CA — MACHINE-DRAFTED, not yet reviewed.
// Legal pages (07 UX-010, 10 §7.1), read only by server components so the text never reaches the browser bundle.
// TODO(legal): counsel must review before launch: PIPEDA, Law 25, CASL, provincial consumer law, limitation of liability.
export const legal = {
  draft: "Ceci est une ébauche. Elle n'a pas encore été révisée par un juriste et peut changer avant le lancement.",
  version: "Version {version}",
  older: "Voici la version {version}, qui a été remplacée. C'est le texte que vous avez accepté si votre reçu l'indique.",
  olderGone: "La version {version} est une ancienne version, et son texte n'est plus ici. Voici le texte actuel.",
  terms: {
    title: "Conditions d'utilisation", lead: "En bref : vous achetez au restaurant, et DJL Order transmet la commande.",
    seller: { title: "À qui vous achetez", body: "Le restaurant vous vend la nourriture et encaisse le paiement. Il est le commerçant officiel, et son nom figure sur votre reçu." },
    platform: { title: "Ce que fait DJL Order", body: "DJL Order affiche les menus, transmet votre commande au restaurant et organise un livreur si vous choisissez la livraison. Nous ne sommes pas le restaurant et ne préparons pas les plats." },
    price: { title: "Ce que vous payez", body: "Vous payez le prix du menu, les taxes, des frais DJL Order fixes de 1,00 $ et le prix du livreur si vous choisissez la livraison. Le total complet s'affiche avant le paiement. Le pourboire est facultatif, commence à zéro et va entièrement au livreur." },
    charge: { title: "Quand vous êtes débité", body: "À la commande, une retenue est placée sur votre carte. Vous n'êtes débité qu'une fois la commande acceptée par le restaurant. S'il refuse ou ne répond pas à temps, la retenue est levée." },
    cancel: { title: "Si vous changez d'avis", body: "L'annulation est gratuite tant que le restaurant n'a pas accepté. Ensuite, la cuisine a commencé : adressez-vous au restaurant ou à nous. La page des remboursements explique la suite." },
    delivery: { title: "Livraison", body: "Des entreprises de livraison indépendantes ou les livreurs du restaurant apportent votre commande. Les heures sont estimées. Quelqu'un doit être joignable à l'adresse et au numéro fournis." },
    allergens: { title: "Allergènes", body: "Les renseignements sur les allergènes viennent du restaurant et peuvent être incomplets. En cas d'allergie grave, appelez le restaurant avant de commander." },
    assistants: { title: "Commander avec ChatGPT ou Claude", body: "Les mêmes conditions s'appliquent quand un assistant prépare votre commande. Les assistants font des erreurs : vérifiez les articles et le total sur notre page avant de payer." },
    fairUse: { title: "Usage raisonnable", body: "Ne passez pas de fausses commandes, ne copiez pas nos fiches en masse et ne contournez pas la sécurité ou les limites. Nous pouvons cesser de servir les comptes qui le font." },
    law: { title: "Droit applicable", body: "Le droit de l'Ontario s'applique, ainsi que les règles de protection du consommateur de votre province." },
  },
  privacy: {
    title: "Confidentialité", lead: "Ce que nous recueillons, pourquoi, et ce que vous pouvez nous demander.",
    collect: { title: "Ce que nous recueillons", body: "Pour une commande, il nous faut un nom, un courriel ou un téléphone, les articles choisis et l'état du paiement. Pour la livraison, il nous faut aussi l'adresse. Les données de carte vont directement à Stripe; nous ne voyons jamais le numéro complet." },
    assistants: { title: "Depuis ChatGPT ou Claude", body: "Nous recevons seulement ce qu'exige une commande, comme un code postal et les articles choisis. Nous ne conservons pas votre conversation et n'acceptons ni adresse ni position exacte par un assistant." },
    use: { title: "Comment nous l'utilisons", body: "Pour passer votre commande, envoyer reçus et suivis, prévenir la fraude et respecter la loi et la fiscalité. Nous ne créons pas de profils publicitaires. Les messages promotionnels exigent d'abord votre accord clair." },
    share: { title: "Qui le reçoit", body: "Le restaurant choisi, Stripe pour le paiement, les services qui envoient nos courriels et textos, et une entreprise de livraison au besoin. Nous ne vendons pas de renseignements personnels." },
    keep: { title: "Combien de temps", body: "Nous gardons les commandes aussi longtemps que la loi fiscale l'exige, et supprimons ou anonymisons le reste quand il n'est plus utile. Les coordonnées et adresses sont chiffrées." },
    choices: { title: "Ce que vous pouvez demander", body: "Vous pouvez demander à voir, corriger ou supprimer vos renseignements, ou retirer un consentement. Certaines commandes doivent être conservées pour des raisons fiscales." },
    cookies: { title: "Témoins", body: "Nous utilisons seulement les témoins nécessaires : langue, connexion et paiement en cours. Votre panier reste dans votre navigateur. Il n'y a aucun traceur publicitaire." },
    contact: { title: "Nous joindre", body: "Écrivez à {email} pour toute question ou demande sur la confidentialité." },
  },
  refunds: {
    title: "Remboursements et annulations", lead: "Ce qui arrive à votre argent quand les plans changent ou qu'un problème survient.",
    before: { title: "Avant l'acceptation", body: "Annulez sur la page de votre commande. Vous n'êtes pas débité, et la retenue sur votre carte est levée." },
    after: { title: "Après l'acceptation", body: "La cuisine a commencé, donc le remboursement n'est pas automatique. Si le restaurant annule, vous récupérez tout, y compris les frais DJL Order." },
    wrong: { title: "Article manquant, erroné ou jamais livré", body: "Dites-le-nous depuis la page de votre commande. Nous vérifions auprès du restaurant ou du livreur et remboursons ce qui a mal tourné, taxe comprise." },
    amount: { title: "Quand un remboursement n'est pas possible", body: "Si l'adresse ou le téléphone était erroné, si personne n'était joignable ou si la commande n'a pas été ramassée, elle n'est généralement pas remboursable." },
    timing: { title: "Délai", body: "Le remboursement revient sur la carte utilisée. Les banques l'affichent en général en 5 à 10 jours ouvrables." },
    contact: { title: "Nous joindre", body: "Écrivez à {email} avec votre code de commande. N'indiquez aucun numéro de carte." },
  },
  accessibility: {
    title: "Accessibilité", lead: "Tout le monde devrait pouvoir commander son souper.",
    goal: { title: "Notre objectif", body: "Ce site est conçu pour respecter les WCAG 2.2, niveau AA." },
    how: { title: "Comment nous vérifions", body: "Chaque page est testée pour le clavier, le contraste, les étiquettes, la taille du texte et la réduction des animations, en clair, en sombre et dans chaque langue." },
    gaps: { title: "Lacunes connues", body: "Les menus sont rédigés par les restaurants; certaines descriptions peuvent manquer de clarté. Les textes en français et en chinois traditionnel attendent encore une révision professionnelle." },
    contact: { title: "Dites-nous ce qui ne va pas", body: "Écrivez à {email} en précisant la page et l'appareil ou l'aide technique utilisés. Vous pouvez aussi nous poser vos questions par courriel." },
  },
} as const;
