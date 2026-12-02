'use client';

import { authFetch } from '@/lib/auth-fetch';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useFirestore, useCollection, useMemoFirebase, useUserProfile, useDoc } from '@/firebase';
import { collection, query, where, doc } from 'firebase/firestore';
import { createAccountByAdmin } from '@/firebase/auth/client';
import type { EstablishmentSettings } from '@/app/establishment/page';
import type { UserProfile } from '@/firebase';
import type { ServiceWithId } from '@/app/services/page';
import { useToast } from '@/hooks/use-toast';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, UserPlus, AlertCircle, Upload, User } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import Link from 'next/link';
import { Textarea } from '@/components/ui/textarea';

const formSchema = z.object({
  name: z.string().min(2, { message: 'O nome é obrigatório e deve ter pelo menos 2 caracteres.' }),
  email: z.string().email({ message: 'Por favor, insira um e-mail válido.' }),
  password: z.string().min(6, { message: 'A senha deve ter no mínimo 6 caracteres.' }),
  role: z.enum(['client', 'professional', 'admin']),
  serviceIds: z.array(z.string()).optional(),
  phoneNumber: z.string().optional(),
  birthDate: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  photoURL: z.string().optional(),
});

type NewUserFormValues = z.infer<typeof formSchema>;

export default function NewUserPage() {
  const router = useRouter();
  const { userProfile: adminProfile, isLoading: isAdminLoading } = useUserProfile();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);

  const servicesCollection = useMemoFirebase(() => (firestore ? collection(firestore, 'services') : null), [firestore]);
  const { data: allServices, isLoading: areServicesLoading } = useCollection<ServiceWithId>(servicesCollection);

  const settingsRef = useMemoFirebase(() => (firestore ? doc(firestore, 'establishmentSettings', 'main') : null), [firestore]);
  const { data: settings, isLoading: areSettingsLoading } = useDoc<EstablishmentSettings>(settingsRef);

  const professionalsQuery = useMemoFirebase(() => (firestore ? query(collection(firestore, 'users'), where('role', '==', 'professional')) : null), [firestore]);
  const { data: professionals, isLoading: areProfessionalsLoading } = useCollection<UserProfile>(professionalsQuery);

  const form = useForm<NewUserFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      role: 'professional',
      serviceIds: [],
      phoneNumber: '',
      birthDate: '',
      address: '',
      notes: '',
      photoURL: '',
    },
  });

  // Redirect if not admin
  useEffect(() => {
    if (!isAdminLoading && adminProfile?.role !== 'admin') {
      router.push('/schedule');
    }
  }, [isAdminLoading, adminProfile, router]);

  const watchedRole = form.watch('role');

  async function onSubmit(values: NewUserFormValues) {
    setIsSaving(true);
    const { error } = await createAccountByAdmin({
      name: values.name,
      email: values.email,
      pass: values.password,
      role: values.role as 'professional' | 'admin' | 'client',
      serviceIds: values.role === 'professional' ? values.serviceIds : [],
      phoneNumber: values.phoneNumber,
      birthDate: values.birthDate,
      address: values.address,
      notes: values.notes,
      photoURL: values.photoURL,
    });

    setIsSaving(false);

    if (error) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar membro',
        description: error.code === 'auth/email-already-in-use' ? 'Este e-mail já está em uso.' : 'Não foi possível criar o membro.',
      });
    } else {
      toast({
        title: 'Membro criado!',
        description: `O membro ${values.name} foi criado com sucesso.`,
      });
      router.push('/team');
    }
  }

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'uploads/team');
      
      const response = await authFetch('/api/upload', { method: 'POST', body: formData });
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Falha no upload');
      }

      form.setValue('photoURL', data.url, { shouldDirty: true });
      toast({ title: 'Upload concluído', description: 'A foto foi enviada com sucesso.' });
    } catch (error: any) {
      console.error('Error uploading photo:', error);
      toast({ variant: 'destructive', title: 'Erro no Upload', description: error?.message || 'Não foi possível enviar a foto.' });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const isLoading = isAdminLoading || areServicesLoading || areSettingsLoading || areProfessionalsLoading;

  if (isLoading || !adminProfile || adminProfile.role !== 'admin' || !allServices) {
    return (
      <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
        <Skeleton className="h-10 w-64" />
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </CardHeader>
          <CardContent className="space-y-8">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="flex justify-end gap-2">
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-10 w-24" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center gap-4">
        <UserPlus className="w-8 h-8 text-secondary" />
        <h1 className="text-3xl font-headline font-bold tracking-tight">
          Adicionar Novo Membro
        </h1>
      </div>

      {settings?.planLimits?.team?.maxProfessionals !== undefined && professionals && professionals.length >= settings.planLimits.team.maxProfessionals ? (
        <Alert variant="destructive" className="max-w-2xl">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Limite de Profissionais Atingido</AlertTitle>
          <AlertDescription className="mt-2 space-y-4">
            <p>O seu plano atual permite o cadastro de no máximo <strong>{settings.planLimits.team.maxProfessionals}</strong> profissionais.</p>
            <p>Para adicionar mais membros à sua equipe, você precisará fazer um upgrade no seu plano.</p>
            <Button variant="outline" className="mt-4 bg-background" asChild>
              <Link href="/team">Voltar para a Equipe</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="font-headline">Dados do Membro</CardTitle>
            <CardDescription>Crie uma conta para um novo profissional, administrador ou cliente.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <FormField control={form.control} name="photoURL" render={({ field }) => (
                <FormItem className="flex flex-col sm:items-center gap-4 sm:flex-row p-4 border rounded-xl bg-muted/20">
                  <div className="flex-shrink-0 w-24 h-24 rounded-full overflow-hidden border-2 border-border bg-muted flex items-center justify-center">
                    {field.value ? (
                      <img src={field.value} alt="Foto de perfil" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-10 h-10 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex flex-col gap-2 w-full sm:w-auto">
                    <FormLabel>Foto de Perfil</FormLabel>
                    <div className="relative inline-block">
                      <Input
                        type="file"
                        accept="image/*"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        onChange={handlePhotoUpload}
                        disabled={isUploadingPhoto}
                      />
                      <Button type="button" variant="outline" disabled={isUploadingPhoto}>
                        {isUploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                        {field.value ? 'Trocar Foto' : 'Enviar Foto'}
                      </Button>
                    </div>
                    <FormDescription>Ideal para profissionais se conectarem com clientes.</FormDescription>
                  </div>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome Completo</FormLabel>
                  <FormControl>
                    <Input placeholder="Nome do usuário" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem>
                  <FormLabel>E-mail</FormLabel>
                  <FormControl>
                    <Input type="email" placeholder="email@exemplo.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="password" render={({ field }) => (
                <FormItem>
                  <FormLabel>Senha</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="Senha com no mínimo 6 caracteres" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Função do Usuário</FormLabel>
                    <Select onValueChange={(v) => { if (v) field.onChange(v); }} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione uma função" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="professional">Profissional</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="client">Cliente</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {(watchedRole === 'client' || watchedRole === 'professional') && (
                <div className="space-y-6 rounded-md border p-4">
                  <h3 className="text-sm font-medium text-muted-foreground">Dados Pessoais (Opcional)</h3>
                  <FormField
                    control={form.control}
                    name="phoneNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Telefone</FormLabel>
                        <FormControl>
                          <Input placeholder="(99) 99999-9999" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="birthDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Data de Nascimento</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Endereço</FormLabel>
                        <FormControl>
                          <Input placeholder="Endereço completo" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {watchedRole === 'client' && (
                    <FormField
                      control={form.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Notas Internas sobre o Cliente</FormLabel>
                          <FormControl>
                            <Textarea placeholder="Preferências, alergias, ou outras anotações sobre o cliente." {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              )}

              {watchedRole === 'professional' && (
                <FormField
                  control={form.control}
                  name="serviceIds"
                  render={({ field }) => (
                    <FormItem>
                      <div className="mb-4">
                        <FormLabel className="text-base">Serviços Habilitados</FormLabel>
                        <p className="text-sm text-muted-foreground">
                          Selecione os serviços que este profissional pode executar.
                        </p>
                      </div>
                      <ScrollArea className="h-48 rounded-md border p-4">
                        {allServices.map((service) => (
                          <FormItem key={service.id} className="flex flex-row items-start space-x-3 space-y-0 mb-4">
                            <FormControl>
                              <Checkbox
                                checked={field.value?.includes(service.id)}
                                onCheckedChange={(checked) => {
                                  return checked
                                    ? field.onChange([...(field.value || []), service.id])
                                    : field.onChange(
                                      (field.value || []).filter(
                                        (value) => value !== service.id
                                      )
                                    );
                                }}
                              />
                            </FormControl>
                            <FormLabel className="font-normal">
                              {service.name}
                            </FormLabel>
                          </FormItem>
                        ))}
                      </ScrollArea>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="ghost" asChild>
                  <Link href="/team">Cancelar</Link>
                </Button>
                <Button type="submit" disabled={isSaving}>
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Criar Membro
                </Button>
              </div>
            </form>
          </Form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
